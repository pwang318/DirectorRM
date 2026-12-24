-- Relationship lanes (Director rule, 2026-12-24):
--   Channel, A and B are the Director's; new and C agents are Amanda's; no lead or closing in 90 days goes to Reconnect with Amanda.
-- rm_owner_exceptions holds the accounts the Director chose to leave where they are. Moves happen only through
-- rm2027_owner_decision, which needs a Director session and changes ownership, open work and history together or not at all.
create table if not exists public.rm_owner_exceptions (
  agent_key text not null, kind text not null check (kind in ('handoff','quiet')),
  agent_name text not null, keep_until date, note text, decided_by text not null default 'Nyny', decided_at timestamptz not null default now(),
  primary key (agent_key, kind));
alter table public.rm_owner_exceptions enable row level security;
drop policy if exists rm_owner_exceptions_read on public.rm_owner_exceptions;
create policy rm_owner_exceptions_read on public.rm_owner_exceptions for select to anon, authenticated using (true);
revoke all on public.rm_owner_exceptions from anon, authenticated;
grant select on public.rm_owner_exceptions to anon, authenticated;

insert into public.rm_owner_exceptions(agent_key,kind,agent_name,note)
select public.rm2027_key(n), k, n, 'Director decision, December 2026'
from (values ('John Brunner','handoff'),('Heather Henry-Minor','handoff'),('Courtney Hamilton','quiet'),('John Lubinsky','quiet'),('Mary McMichael','quiet'),('Sam Cooper','quiet')) v(n,k)
on conflict do nothing;

create or replace function public.rm2027_owner_decision(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare k text; op text:=p->>'op'; nm text; today date:=(now() at time zone 'America/New_York')::date;
  c int; last_biz date; d date; old_lp text; n int;
begin
  if not public.rm2027_director_ok(p->>'session') then raise exception 'Director sign-in required to move an account' using errcode='42501'; end if;
  if op is null or op not in ('to_director','keep_rm','to_reconnect','keep_director') then raise exception 'Unknown decision' using errcode='22023'; end if;
  k:=public.rm2027_key(p->>'agent_name');
  if coalesce(k,'')='' then raise exception 'Agent is required' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext('owner:'||k));
  select x.agent_name,x.lp into nm,old_lp from public.agent_assignments x
   where public.rm2027_key(x.agent_name)=k and x.lp is distinct from '__REMOVED__'
     and x.rm=case when op in ('to_director','keep_rm') then 'Amanda' else 'Nyny' end
   order by x.updated_at desc nulls last limit 1 for update;
  if nm is null then raise exception 'The owner changed since this list loaded. Refresh and check again.' using errcode='P0001'; end if;
  perform set_config('app.change_source','Director decision '||op,true);

  if op='keep_rm' or op='keep_director' then
    insert into public.rm_owner_exceptions(agent_key,kind,agent_name,keep_until,note)
    values (k, case op when 'keep_rm' then 'handoff' else 'quiet' end, nm, case op when 'keep_director' then today+30 end, 'Kept by the Director '||today)
    on conflict (agent_key,kind) do update set keep_until=excluded.keep_until,note=excluded.note,decided_at=now();
    return jsonb_build_object('agent_name',nm,'op',op);
  end if;

  if op='to_director' then
    select t.closes into c from public.rm2027_tier_portfolio t where t.agent_key=k;
    if coalesce(c,0)<2 then raise exception 'Power BI shows fewer than two closings for this agent' using errcode='P0001'; end if;
    insert into public.rm_assignment_changes(agent_name,field,old_value,new_value,changed_by) values(nm,'rm','Amanda','Nyny','Nyny');
    update public.agent_assignments set rm='Nyny',updated_at=now() where public.rm2027_key(agent_name)=k and rm='Amanda' and lp is distinct from '__REMOVED__';
    update public.partner_directory set rm='Nyny',updated_at=now() where public.rm2027_key(name)=k and not coalesce(archived,false) and rm='Amanda';
    update public.rm_work_queue set status='superseded',carry_forward_reason='Director-owned account (Nyny) as of '||today,updated_at=now()
     where public.rm2027_key(agent_name)=k and ((owner='Reactivation Ledger' and status='reactivation') or (owner='Amanda' and status='open'));
    update public.rm_next_actions set owner='Nyny',updated_at=now() where agent_key=k and status in ('open','in_progress') and owner='Amanda';
    update public.rm_recovery_cases set owner='Nyny',updated_at=now() where public.rm2027_key(agent_name)=k and closed_at is null and owner='Amanda';
    insert into public.rm_next_actions(idempotency_key,agent_name,agent_key,kind,strategy,action_type,title,detail,owner,due_date,created_by) values
      ('handoff:'||k||':'||today||':intro',nm,k,'introduction','Strengthen team connection','introduction','Introduce Nyny to the agent','Reached '||c||' closings. Call or text to introduce Nyny as their main contact.','Amanda',public.rm2027_workday(today,3),'Nyny'),
      ('handoff:'||k||':'||today||':first',nm,k,'action','Strengthen team connection','outreach','First call after the handoff','Reached '||c||' closings and moved from Amanda. Make the first call after her introduction.','Nyny',public.rm2027_workday(today,5),'Nyny')
    on conflict (idempotency_key) do nothing;
    delete from public.rm_owner_exceptions where agent_key=k and kind='handoff';
    return jsonb_build_object('agent_name',nm,'op',op,'closes',c);
  end if;

  -- to_reconnect
  select greatest(s.last_referral,s.latest_close) into last_biz from public.rm2027_agent_signals() s where s.agent_key=k;
  if last_biz is not null and today-last_biz<=90 then raise exception 'This agent has a lead or closing in the last 90 days' using errcode='P0001'; end if;
  if exists(select 1 from public.core_loans l where l.pipeline_status='active' and k in (public.rm2027_key(l.buyer_agent_name),public.rm2027_key(l.referral_source_name))) then
    raise exception 'This agent has a loan in process, so the account stays with you' using errcode='P0001'; end if;
  insert into public.rm_assignment_changes(agent_name,field,old_value,new_value,changed_by) values(nm,'rm','Nyny','Amanda','Nyny');
  if old_lp is distinct from 'Unassigned' then insert into public.rm_assignment_changes(agent_name,field,old_value,new_value,changed_by) values(nm,'lp',old_lp,'Unassigned','Nyny'); end if;
  update public.agent_assignments set rm='Amanda',lp='Unassigned',updated_at=now() where public.rm2027_key(agent_name)=k and rm='Nyny' and lp is distinct from '__REMOVED__';
  update public.partner_directory set rm='Amanda',lp='Unassigned',updated_at=now() where public.rm2027_key(name)=k and not coalesce(archived,false);
  update public.rm_next_actions set owner='Amanda',updated_at=now() where agent_key=k and status in ('open','in_progress') and owner='Nyny' and kind<>'director_request';
  update public.rm_recovery_cases set owner='Amanda',updated_at=now() where public.rm2027_key(agent_name)=k and closed_at is null and owner='Nyny';
  n:=1; loop d:=public.rm2027_workday(today,n);
    exit when n>=40 or (select count(*) from public.rm_work_queue q where q.owner='Amanda' and q.status='open' and q.work_date=d)<8; n:=n+1; end loop;
  if not exists(select 1 from public.rm_work_queue q where q.owner='Reactivation Ledger' and q.status='reactivation' and public.rm2027_key(q.agent_name)=k) then
    insert into public.rm_work_queue(owner,agent_name,agent_key,source,activity_type,status,reason,work_date,week_start,priority_score)
    values('Reactivation Ledger',nm,'ledger:reactivation:'||k,'Power BI Reactivation','Reactivation','reactivation',
      jsonb_build_object('v',2,'category','Reactivation','reason','No qualifying business in 90 days','previous_lp',old_lp,'previous_rm','Nyny','new_rm','Amanda','reassigned_at',now(),'last_business',last_biz)::text,today,date_trunc('week',today)::date,0)
    on conflict (week_start,agent_key) do update set status='reactivation',reason=excluded.reason,updated_at=now(); end if;
  if not exists(select 1 from public.rm_work_queue q where q.owner='Amanda' and q.status='open' and public.rm2027_key(q.agent_name)=k) then
    insert into public.rm_work_queue(owner,agent_name,agent_key,source,activity_type,status,reason,work_date,week_start,priority_score)
    values('Amanda',nm,k,'Power BI Reactivation','Reconnect Outreach','open','Reactivation · No lead or closing in 90 days · previously '||coalesce(nullif(old_lp,'Unassigned'),'no LP')||'''s, with Nyny. Have a real conversation; a voicemail or unanswered text is not reactivation.',d,date_trunc('week',d)::date,0)
    on conflict (week_start,agent_key) do update set owner='Amanda',status='open',source=excluded.source,activity_type=excluded.activity_type,reason=excluded.reason,work_date=excluded.work_date,completed_at=null,completion_activity_id=null,updated_at=now(); end if;
  delete from public.rm_owner_exceptions where agent_key=k and kind='quiet';
  return jsonb_build_object('agent_name',nm,'op',op,'first_attempt',d);
end $$;
revoke all on function public.rm2027_owner_decision(jsonb) from public;
grant execute on function public.rm2027_owner_decision(jsonb) to anon, authenticated;
