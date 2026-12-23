-- Director relationship board: one read model for overdue work, awaiting replies, relationships needing attention,
-- upcoming commitments and healthy relationships. Additive: no tables changed, no rows deleted.

-- What a logged activity actually was. A voicemail, an unanswered text or an email sent is never a conversation.
create or replace function public.rm_contact_kind(p_type text, p_outcome text, p_notes text)
returns text language sql immutable set search_path to '' as $f$
 with v as (select coalesce(p_type,'') t, coalesce(p_outcome,'') o,
   regexp_replace(regexp_replace(coalesce(p_notes,''),'[\u2063\u2064\u200B\u200C]','','g'),'\[[A-Z0-9_ -]+:[^\]]*\]','','g') n)
 select case
  when t ~* 'snapshot|classification|override|data sync|power bi|tier migration|portfolio (profile|review|·)|ownership|missing growth plan|director private|^clear to close$|^new contract$' or n like '%[TXN_TRIGGER]%' then 'admin'
  when o ~* 'non-call|^completed$|^updated$|cancel|no.?show' or t='' then 'admin'
  when o ~* 'voicemail|\mvm\M|no answer|^text sent|^asked$|follow-up text$' and o !~* 'talked|spoke' then 'attempt'
  when t ~* '^(ctc call|under contract call|transaction call|listing agent update|lp tuesday file update|new contract call)$' then case when o ~* 'talked|spoke|connected|positive|reached' then 'file' else 'attempt' end
  when t ~* 'break bread|meeting|business planning|buddy intro' then case when o ~* 'scheduled' then 'conversation' when o='' and n !~* '\m(met|spoke|talked|tt)\M' then 'attempt' else 'conversation' end
  when o ~* 'talked|spoke|connected|meaningful|meeting (held|scheduled)|answered|in person|no further contact' then
   case when n ~* '\m(lm|left (a )?(vm|voicemail|message))\M' and n !~* '\m(tt|talked|spoke|replied|responded)\M' then 'attempt' else 'conversation' end
  when n ~* '\m(tt|talked|spoke|replied|responded|met with|had lunch|great chat|came (in|and|to)|said|wants)\M' then 'conversation'
  when n ~* '\m(lm|left (a )?(vm|voicemail|message)|emailed|reached out|sent)\M' then 'attempt'
  when o ~* '^positive$' then 'conversation'
  else 'attempt' end from v
$f$;

-- Every dated contact, one row each, from the shared RM log, the LP call log and Director interactions.
create or replace view director_device_private.contact_log as
 select public.relationship_name_key(a.agent_name) agent_key, a.act_date d, public.rm_contact_kind(a.act_type,a.outcome,a.n) kind,
  a.act_type what, coalesce(substring(a.n from '\[LP_OWNER:([^]]+)\]'),substring(a.n from '\[RM_OWNER:([^]]+)\]')) who,
  nullif(left(trim(regexp_replace(regexp_replace(a.n,'\[[A-Za-z0-9_ -]+(:[^\]]*)?\]','','g'),'\s*\| Assignment reason:.*$|^RM assignment: [^.]*\.|⏳ INTAKE PENDING \{[^}]*\}|✅ New Realtor Meeting quick checklist complete:[^🤝]*|\s+',' ','g')),240),'') note,
  'rm:'||a.id::text ref
 from (select id,agent_name,act_type,act_date,outcome,left(split_part(coalesce(notes,''),chr(8291),1),1200) n from public.amanda_activities
  where act_date is not null and act_type not in ('Tuesday Call Plan Snapshot','Transaction Snapshot','Funded Unit Snapshot','Tuesday Contact Classification','Transaction Contact Override','Clear to Close','New Contract','Relationship Ownership Confirmation')) a
 union all
 select public.relationship_name_key(c.agent_name), c.call_date::date, case when c.outcome in ('Answered','In Person') then 'conversation' else 'attempt' end,
  'LP call', c.lp, nullif(left(coalesce(c.note,c.notes,''),240),''), 'lp:'||c.id
 from public.call_logs c where c.call_date ~ '^\d{4}-\d{2}-\d{2}'
 union all
 select public.relationship_name_key(h.agent_name), (h.details->>'interactionDate')::date,
  case when h.details->>'meetingType' ~* 'email|text|voicemail|no answer' then 'attempt'
       when h.details->>'meetingType' ~* 'no new contact|portfolio review' then 'admin'
       when h.details->>'contactDateBasis' like 'Note recorded%' then 'undated' else 'conversation' end,
  coalesce(h.details->>'meetingType','Director interaction'),'Nyny',
  case when h.details->>'visibility'='team' then left(h.details->>'teamSummary',240) end,'hub:'||h.id::text
 from public.director_hub_items h where h.details->>'recordType'='interaction' and h.details->>'interactionDate' ~ '^\d{4}-\d{2}-\d{2}$';
revoke all on director_device_private.contact_log from public,anon,authenticated;

-- Closes an unanswered outreach once a later real conversation happened. Only general outreach that is still
-- "Awaiting Response" qualifies. Anything holding a specific commitment (Action Required, Scheduled, or a shared
-- action with an owner) stays open for a person to close. The original status and date are kept on the record.
create or replace function public.director_reconcile_outreach()
returns integer language plpgsql security definer set search_path to '' as $f$
declare n integer;
begin
 with hit as (
  select h.id, e.d, e.what, e.ref from public.director_hub_items h
  cross join lateral (select c.d,c.what,c.ref from director_device_private.contact_log c
   where c.agent_key=public.relationship_name_key(h.agent_name) and c.kind='conversation'
    and c.d>(h.details->>'interactionDate')::date and c.d<=(now() at time zone 'America/New_York')::date
   order by c.d desc limit 1) e
  where h.status='Awaiting Response' and h.details->>'recordType'='interaction' and h.details->>'meetingType'='Email outreach'
   and h.details->>'interactionDate' ~ '^\d{4}-\d{2}-\d{2}$' and nullif(trim(h.details->>'teamAction'),'') is null
   and exists(select 1 from public.agent_profiles p where p.agent_name=public.relationship_identity(h.agent_name) and coalesce(p.relationship_status,'active')<>'inactive')
   and not exists(select 1 from public.agent_assignments a where public.relationship_name_key(a.agent_name)=public.relationship_name_key(h.agent_name) and a.lp='__REMOVED__'))
 update public.director_hub_items h set status='Complete',updated_at=now(),
  details=h.details||jsonb_build_object('reconciled',jsonb_build_object('on',(now() at time zone 'America/New_York')::date,'by','Automatic: later conversation',
   'evidence',hit.ref,'evidenceDate',hit.d,'evidenceType',hit.what,'previousStatus',h.status,'previousDueDate',h.due_date))
 from hit where hit.id=h.id;
 get diagnostics n=row_count; return n;
end $f$;
revoke all on function public.director_reconcile_outreach() from public,anon,authenticated;

-- Read model. Team PIN shows shared information; private Director items appear only as a count until Director sign-in.
create or replace function public.director_relationships(p_session text default null)
returns jsonb language plpgsql stable security definer set search_path to '' set jit to off as $f$
declare t date:=(now() at time zone 'America/New_York')::date; signed_in boolean:=public.rm2027_director_ok(p_session); r jsonb;
 keys text[]:=array(select public.relationship_name_key(a.agent_name) from public.agent_assignments a where a.rm='Nyny');
begin
 with people as materialized (
  select p.*, public.relationship_name_key(p.agent_name) k, a.rm, a.lp,
   case when p.relationship_type='strategic_partner' or p.strategic_partner_category ilike 'builder%' then 'partner' else 'realtor' end lane,
   case when lower(p.tier)='channel' then 'Channel' else coalesce(nullif(p.powerbi_level,''),nullif(p.tier,'')) end grade
  from public.agent_profiles p left join public.agent_assignments a on upper(trim(a.agent_name))=upper(trim(p.agent_name))
  where coalesce(p.relationship_status,'active')<>'inactive' and not coalesce(p.do_not_contact,false)
   and coalesce(p.display_name,'') not in ('__HIDDEN__','__ROSTER_DELETE_V42__') and coalesce(a.lp,'')<>'__REMOVED__'
 ), hub as materialized (select h.*, public.relationship_name_key(h.agent_name) hk from public.director_hub_items h
 ), notes as materialized (select s.*, public.relationship_name_key(s.agent_name) hk from public.relationship_shared_notes s
 ), visits as materialized (select e.event_date, public.relationship_name_key(e.agent_name) hk from public.face_time_events e where e.status='scheduled'
 ), open_items as materialized (
  select h.*, q.agent_name person, q.k, coalesce(q.lane,'realtor') lane, q.lp, q.rm, q.grade, (h.details->>'visibility')='team' shared,
   case when h.due_date<t then 'overdue' when h.status='Awaiting Response' then 'awaiting' else 'upcoming' end bucket
  from hub h left join people q on q.k=h.hk
  where h.status in ('Action Required','Scheduled','Awaiting Response') and (h.agent_name is null or q.k is not null)
 ), items as materialized (
  select o.*, (o.bucket='awaiting' and o.due_date is null and exists(select 1 from open_items x where x.k=o.k and x.id<>o.id and x.due_date is not null)) folded
  from open_items o
 ), mine as materialized (select * from people where rm='Nyny'
 ), log as materialized (select c.* from director_device_private.contact_log c where c.agent_key=any(keys) and c.d<=t and c.d>=t-400
 ), facts as (
  select m.*, conv.d conv_d, conv.what conv_what, conv.who conv_who, conv.note conv_note, conv.kind conv_kind, att.d att_d, att.what att_what,
   fb.interaction_date fb_d, fb.summary fb_text, fb.interaction_type fb_type, fbh.undated fb_undated, rec.recommendation rec_text, nx.d touch,
   (select count(*) from items i where i.k=m.k and i.bucket='overdue' and (signed_in or i.shared)) n_over,
   (select min(i.due_date) from items i where i.k=m.k and i.bucket<>'overdue' and i.due_date>=t and (signed_in or i.shared)) up_due,
   (select count(*) from items i where i.k=m.k and i.bucket='awaiting' and (signed_in or i.shared)) n_wait,
   case when m.grade in ('A','Channel') or m.co_marketing then 30 when m.grade='B' or m.high_potential_flag then 45 else 90 end cadence
  from mine m
  left join lateral (select * from log l where l.agent_key=m.k and l.kind in ('conversation','file') order by l.d desc,(l.kind='conversation') desc limit 1) conv on true
  left join lateral (select * from log l where l.agent_key=m.k and l.kind='attempt' order by l.d desc limit 1) att on true
  left join lateral (select s.* from notes s where s.hk=m.k and s.interaction_type !~* 'email|no new contact' order by s.interaction_date desc limit 1) fb on true
  left join lateral (select (h.details->>'contactDateBasis') like 'Note recorded%' undated from hub h where h.id=fb.id) fbh on true
  left join lateral (select s.recommendation from notes s where s.hk=m.k and nullif(s.recommendation,'') is not null and s.interaction_type !~* 'email' order by s.interaction_date desc limit 1) rec on true
  left join lateral (select min(z.d) d from (
    select m.next_meeting_date d union all select m.next_rm_followup union all
    select e.event_date from visits e where e.hk=m.k union all
    select (h.details->>'nextReviewDate')::date from hub h where h.hk=m.k and h.details->>'nextReviewDate' ~ '^\d{4}-\d{2}-\d{2}$') z where z.d>=t) nx on true
 ), judged as (
  select f.*, array_remove(array[
    case when lane='realtor' and coalesce(total_leads_past_year,0)>=2 and latest_lead_date<t-60 then 'No new referral since '||to_char(latest_lead_date,'Mon FMDD')||' after '||total_leads_past_year||' in the past year' end,
    case when conv_d is null then 'No conversation on record' when conv_d<t-cadence then (t-conv_d)||' days since the last logged conversation' end,
    case when next_rm_followup<t and coalesce(conv_d,'2000-01-01')<next_rm_followup then 'Follow-up planned for '||to_char(next_rm_followup,'Mon FMDD')||' has no conversation logged since' end,
    case when satisfaction_rating<=3 then 'Satisfaction rated '||satisfaction_rating||' of 5' end,
    case when competitor_risk_flag then 'Competitor risk flagged' end],null) signals
  from facts f
 )
 select jsonb_build_object('today',t,'signedIn',signed_in,'powerBiThrough',(select max(powerbi_last_seen_at) from public.agent_profiles),
  'lpCallsThrough',(select max(call_date) from public.call_logs),
  'tasks',coalesce((select jsonb_agg(case when signed_in or i.shared then jsonb_build_object('id',i.id,'agent',i.person,'lane',i.lane,'bucket',i.bucket,'folded',i.folded,
     'status',i.status,'due',i.due_date,'owner',i.lp_name,'lp',i.lp,'rm',i.rm,'grade',i.grade,'type',coalesce(i.details->>'meetingType',i.title),'since',i.details->>'interactionDate',
     'next',case when signed_in then nullif(i.details->'directorReview'->>'nextStep','') end,
     'action',case when signed_in then coalesce(nullif(i.details->>'teamAction',''),nullif(i.details->>'action',''),i.details->'directorReview'->>'nextStep',nullif(i.details->>'recommendation',''),i.notes) else nullif(i.details->>'teamAction','') end,
     'summary',case when signed_in and not i.shared then left(i.notes,400) else i.details->>'teamSummary' end,'private',not i.shared)
    else jsonb_build_object('lane',i.lane,'bucket',i.bucket,'folded',i.folded,'status',i.status,'due',i.due_date,'locked',true) end order by i.due_date nulls last,i.person) from items i),'[]'::jsonb),
  'people',coalesce((select jsonb_agg(jsonb_build_object('agent',j.agent_name,'lane',j.lane,'category',j.strategic_partner_category,'grade',j.grade,'lp',coalesce(j.lp,'Unassigned'),'rm',j.rm,
     'closes',j.closes_past_year,'leads',j.total_leads_past_year,'lastLead',j.latest_lead_date,'coMarketing',coalesce(j.co_marketing,false),'highPotential',coalesce(j.high_potential_flag,false),
     'lastContact',case when j.conv_d is null then null else jsonb_build_object('date',j.conv_d,'type',j.conv_what,'who',j.conv_who,'note',case when j.conv_kind='conversation' then j.conv_note end,'file',j.conv_kind='file') end,
     'lastAttempt',case when j.att_d>coalesce(j.conv_d,'2000-01-01') then jsonb_build_object('date',j.att_d,'type',j.att_what) end,
     'profileContact',case when j.last_meaningful_contact_date>coalesce(j.conv_d,'2000-01-01') and j.last_meaningful_contact_date<=t then j.last_meaningful_contact_date end,
     'feedback',case when j.fb_text is null then null else jsonb_build_object('date',j.fb_d,'text',j.fb_text,'undated',coalesce(j.fb_undated,false)) end,
     'strategy',nullif(j.next_growth_opportunity,''),'recommendation',j.rec_text,'nextTouch',least(j.touch,j.up_due),'signals',to_jsonb(j.signals),
     'group',case when j.n_over>0 then 'overdue' when cardinality(j.signals)=0 then 'healthy' when j.up_due is not null then 'scheduled' else 'attention' end,
     'upcoming',j.up_due is not null,'awaiting',j.n_wait>0) order by j.agent_name) from judged j),'[]'::jsonb)) into r;
 return r;
end $f$;
revoke all on function public.director_relationships(text) from public;
grant execute on function public.director_relationships(text) to anon,authenticated,service_role;
revoke all on function public.rm_contact_kind(text,text,text) from public;
grant execute on function public.rm_contact_kind(text,text,text) to anon,authenticated,service_role;

select cron.schedule('director-reconcile-outreach','*/15 * * * *','select public.director_reconcile_outreach()');
