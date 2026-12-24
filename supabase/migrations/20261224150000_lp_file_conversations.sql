-- LPs stopped using the weekly call log on Aug 31, 2026 and now work from core_tasks. Their buyer-agent contact on loan files
-- becomes part of the Director contact log: "spoke" is a file conversation, "update sent" and "attempted" are attempts.
-- File notes stay out (they can hold borrower details). Read-only view change: no table or row is altered.
do $m$
declare base text:=rtrim(pg_get_viewdef('director_device_private.contact_log'::regclass),E'; \n');
begin
 if position('core_tasks' in base)>0 then return; end if;
 execute 'create or replace view director_device_private.contact_log as '||base||$v$
 union all
 select public.relationship_name_key(l.buyer_agent_name),(coalesce(t.conversation_at,t.completed_at) at time zone 'America/New_York')::date,
  case when t.agent_outcome='spoke' then 'file'::text else 'attempt'::text end,'LP file update'::text,t.owner_lp,null::text,'core:'||t.id::text
 from public.core_tasks t join public.core_loans l on l.loan_number=t.loan_number
 where t.agent_outcome in ('spoke','update_sent','attempted') and coalesce(t.conversation_at,t.completed_at) is not null and nullif(trim(l.buyer_agent_name),'') is not null$v$;
end $m$;
