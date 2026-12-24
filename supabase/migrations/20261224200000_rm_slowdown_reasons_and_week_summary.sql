-- Why quiet agents went quiet, and the Director's weekly summary (Director rule, Dec 24, 2026).
-- Quiet = no lead and no closing in 60 days and nothing in process. Slower but active agents never need a reason.
create table if not exists public.rm_slowdown_reasons (
  id bigint generated always as identity primary key, agent_key text not null, agent_name text not null,
  reason text not null check (reason in ('Market slowdown','Personal circumstances','Working with another lender','Service concerns','Communication concerns','Lack of engagement','Team or ownership transition','Reduced production or part-time status','Retirement or career change','Unknown')),
  note text check (length(note) <= 500), noted_by text not null check (noted_by in ('Amanda','Nyny')), noted_on date not null default ((now() at time zone 'America/New_York')::date), created_at timestamptz not null default now());
create index if not exists rm_slowdown_reasons_agent on public.rm_slowdown_reasons(agent_key, noted_on desc);
alter table public.rm_slowdown_reasons enable row level security;
revoke all on public.rm_slowdown_reasons from anon, authenticated;

insert into public.rm_slowdown_reasons(agent_key,agent_name,reason,noted_by,noted_on)
select public.rm2027_key(c.agent_name),c.agent_name,c.reduced_activity_reason,'Amanda',(c.updated_at at time zone 'America/New_York')::date
from public.rm_recovery_cases c where c.closed_at is null and c.reduced_activity_reason is not null
  and not exists(select 1 from public.rm_slowdown_reasons r where r.agent_key=public.rm2027_key(c.agent_name));

create or replace function public.rm2027_reason_history() returns table(agent_key text, reason text, noted_on date, noted_by text, note text)
language sql stable security definer set search_path to '' as $$
  select r.agent_key,r.reason,r.noted_on,r.noted_by,r.note from public.rm_slowdown_reasons r
  union all select o.agent_key,o.reduced_activity_reason,(o.created_at at time zone 'America/New_York')::date,coalesce(o.employee,'Amanda'),null
  from public.rm_outreach_log o where nullif(o.reduced_activity_reason,'') is not null $$;

create or replace function public.rm2027_quiet_agents() returns table(agent_key text, agent_name text, display_name text, owner text, tier text, lp text, last_business date, days integer)
language sql stable security definer set search_path to '' as $$
  with t as (select (now() at time zone 'America/New_York')::date d),
  busy as (select public.rm2027_key(l.buyer_agent_name) k from public.core_loans l where l.pipeline_status='active' union select public.rm2027_key(l.referral_source_name) from public.core_loans l where l.pipeline_status='active'
    union select public.rm2027_key(b.agent_name) from public.core_pab_buyers b where not coalesce(b.closed,false) and coalesce(b.in_latest_file,true)),
  s as (select x.*, greatest(x.last_referral,x.latest_close) lb from public.rm2027_agent_signals() x where x.eligible)
  select s.agent_key,s.agent_name,s.display_name,s.owner,s.tier,s.lp,s.lb,(t.d-s.lb)::int from s cross join t
  where s.lb is not null and t.d-s.lb>=60 and not exists(select 1 from busy where busy.k=s.agent_key) $$;

-- Someone talked with a quiet agent (since the rule began) and no reason has been recorded since their last business.
-- "Unknown" is accepted, and is asked again after the next conversation.
create or replace function public.rm2027_reasons_needed() returns table(agent_name text, display_name text, owner text, tier text, last_business date, days integer, talked_on date, talked_by text)
language sql stable security definer set search_path to '' as $$
  with talk as (select distinct on (public.rm2027_key(c.agent_key)) public.rm2027_key(c.agent_key) k, c.d, case when c.ref like 'hub:%' or c.who='Nyny' then 'Nyny' else 'Amanda' end who
    from director_device_private.contact_log c where c.kind='conversation' and c.ref ~ '^(rm|hub):' and c.d between date '2026-12-24' and (now() at time zone 'America/New_York')::date
    order by public.rm2027_key(c.agent_key), c.d desc)
  select q.agent_name,q.display_name,q.owner,q.tier,q.last_business,q.days,talk.d,talk.who from public.rm2027_quiet_agents() q join talk on talk.k=q.agent_key
  where not exists(select 1 from public.rm2027_reason_history() h where h.agent_key=q.agent_key and h.noted_on>q.last_business and (h.reason<>'Unknown' or h.noted_on>=talk.d))
  order by talk.d, q.agent_name $$;

create or replace function public.rm2027_save_reason(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare nm text; k text; r public.rm_slowdown_reasons;
begin
  k:=public.rm2027_key(p->>'agent_name');
  select a.agent_name into nm from public.agent_profiles a where public.rm2027_key(a.agent_name)=k order by (a.agent_name=p->>'agent_name') desc limit 1;
  if nm is null then raise exception 'Agent not found' using errcode='P0002'; end if;
  insert into public.rm_slowdown_reasons(agent_key,agent_name,reason,note,noted_by) values(k,nm,p->>'reason',nullif(btrim(p->>'note'),''),coalesce(nullif(p->>'by',''),'Amanda')) returning * into r;
  update public.agent_profiles set reduced_activity_reason=r.reason where agent_name=nm;
  update public.rm_recovery_cases set reduced_activity_reason=r.reason where public.rm2027_key(agent_name)=k and closed_at is null;
  return jsonb_build_object('agent_name',nm,'reason',r.reason);
end $$;

create or replace function public.rm2027_week_summary(p_from date) returns jsonb
language sql stable security definer set search_path to '' as $$
with t as (select (now() at time zone 'America/New_York')::date d),
w as (select p_from f, p_from+6 e, least(p_from+6,(select d from t),(select data_through from public.velocify_coverage)) thru),
sig as materialized (select * from public.rm2027_agent_signals()),
ref as materialized (select r.agent_key,r.lead_key,r.referral_date rd,coalesce(s.owner,'Other') owner from public.rm2027_referrals r left join sig s on s.agent_key=r.agent_key where r.referral_date>p_from-130),
wk as (select n, count(ref.lead_key) c, count(ref.lead_key) filter(where ref.owner='Nyny') ny, count(ref.lead_key) filter(where ref.owner='Amanda') am
  from generate_series(0,8) n cross join w left join ref on ref.rd between w.f-7*n and w.thru-7*n group by n),
quiet as materialized (select * from public.rm2027_quiet_agents()),
busy as (select k,count(*) n from (select distinct l.loan_number, public.rm2027_key(x.nm) k from public.core_loans l cross join lateral (values(l.buyer_agent_name),(l.referral_source_name)) x(nm) where l.pipeline_status='active' and coalesce(x.nm,'')<>'') y group by 1),
vol as (select ref.agent_key, count(*) filter(where rd>w.thru-30 and rd<=w.thru) l30, count(*) filter(where rd<=w.thru-30 and rd>w.thru-120) p90, max(rd) last from ref cross join w group by 1),
slow as (select s.display_name,s.agent_name,s.owner,s.tier,v.l30,round(v.p90/3.0,1) usual,v.last,s.latest_close,coalesce(b.n,0) in_process from vol v join sig s on s.agent_key=v.agent_key left join busy b on b.k=v.agent_key
  where s.eligible and v.p90>=3 and v.l30<=v.p90/6.0 and not exists(select 1 from quiet q where q.agent_key=v.agent_key)),
hist as (select distinct on (agent_key) * from public.rm2027_reason_history() order by agent_key,noted_on desc),
qr as (select q.*, case when h.noted_on>q.last_business then h.reason end reason from quiet q left join hist h using(agent_key)),
rec as (select r.* from public.rm_daily_recaps r cross join w where r.work_date between w.f and w.e)
select jsonb_build_object('from',(select f from w),'to',(select e from w),'through',(select thru from w),
 'leads',(select jsonb_build_object('total',c,'nyny',ny,'amanda',am) from wk where n=0),
 'normal',(select jsonb_build_object('total',round(avg(c),1),'nyny',round(avg(ny),1),'amanda',round(avg(am),1)) from wk where n>0),
 'slower',coalesce((select jsonb_agg(to_jsonb(slow) order by usual-l30 desc,agent_name) from slow),'[]'),
 'quiet',jsonb_build_object('nyny',(select count(*) from qr where owner='Nyny'),'amanda',(select count(*) from qr where owner='Amanda'),
   'reasons',coalesce((select jsonb_object_agg(r,n) from (select coalesce(reason,'none') r,count(*) n from qr group by 1) x),'{}'),
   'crossed',coalesce((select jsonb_agg(jsonb_build_object('agent_name',q.agent_name,'display_name',q.display_name,'owner',q.owner,'last_business',q.last_business,'reason',q.reason) order by q.last_business) from qr q cross join w where q.last_business+60 between w.f and w.e),'[]')),
 'learned',coalesce((select jsonb_agg(jsonb_build_object('agent_name',coalesce(s.display_name,h.agent_key),'reason',h.reason,'note',h.note,'by',h.noted_by) order by h.noted_on) from public.rm2027_reason_history() h left join sig s on s.agent_key=h.agent_key cross join w where h.noted_on between w.f and w.e),'[]'),
 'recaps',coalesce((select jsonb_agg(jsonb_build_object('d',work_date,'needs',case when needs is null or btrim(needs) ~* '^(none|no|nope|nothing|n/?a)[.! ]*$' then null else needs end) order by work_date) from rec),'[]'),
 'overdue',(select count(*) from public.rm_next_actions a where a.owner='Amanda' and a.status in ('open','in_progress') and a.due_date<(select d from t)),
 'asks',coalesce((select jsonb_agg(jsonb_build_object('agent_name',a.agent_name,'detail',a.detail,'due',a.due_date) order by a.due_date) from public.rm_next_actions a where a.owner='Nyny' and a.kind='director_request' and a.created_by='Amanda' and a.status in ('open','in_progress')),'[]')) $$;

revoke all on function public.rm2027_reason_history(), public.rm2027_quiet_agents(), public.rm2027_reasons_needed(), public.rm2027_save_reason(jsonb), public.rm2027_week_summary(date) from public;
grant execute on function public.rm2027_reasons_needed(), public.rm2027_save_reason(jsonb), public.rm2027_week_summary(date) to anon, authenticated;
revoke all on function public.rm2027_reason_history(), public.rm2027_quiet_agents() from anon, authenticated;
