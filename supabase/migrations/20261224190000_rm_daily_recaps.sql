-- One recap per day in Amanda's own words. Read by both trackers; written only through rm2027_save_recap (today or the past week,
-- and never over a newer version from another device). Not counted as activity.
create table if not exists public.rm_daily_recaps (
  owner text not null check (owner = 'Amanda'), work_date date not null,
  did text not null check (length(btrim(did)) between 1 and 4000), needs text check (length(needs) <= 2000),
  revision integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (owner, work_date));
alter table public.rm_daily_recaps enable row level security;
drop policy if exists rm_daily_recaps_read on public.rm_daily_recaps;
create policy rm_daily_recaps_read on public.rm_daily_recaps for select to anon, authenticated using (true);
revoke all on public.rm_daily_recaps from anon, authenticated;
grant select on public.rm_daily_recaps to anon, authenticated;
create or replace function public.rm2027_save_recap(p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d date:=(p->>'work_date')::date; t date:=(now() at time zone 'America/New_York')::date; rev int:=coalesce((p->>'revision')::int,0); r public.rm_daily_recaps;
begin
  if d is null or d>t or d<t-7 then raise exception 'Recaps can be saved for today or the past week' using errcode='23514'; end if;
  if btrim(coalesce(p->>'did',''))='' then raise exception 'Write what you worked on first' using errcode='23514'; end if;
  insert into public.rm_daily_recaps(owner,work_date,did,needs) values('Amanda',d,btrim(p->>'did'),nullif(btrim(p->>'needs'),''))
  on conflict (owner,work_date) do update set did=excluded.did,needs=excluded.needs,revision=public.rm_daily_recaps.revision+1,updated_at=now()
    where public.rm_daily_recaps.revision=rev
  returning * into r;
  if r.owner is null then raise exception 'This recap was changed on another device. Refresh to see the latest, then save again.' using errcode='P0001'; end if;
  return to_jsonb(r);
end $$;
revoke all on function public.rm2027_save_recap(jsonb) from public;
grant execute on function public.rm2027_save_recap(jsonb) to anon, authenticated;
