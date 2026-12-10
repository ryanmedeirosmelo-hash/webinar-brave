alter table public.estudio_live_jobs
  add column executor text not null default 'vps' check (executor in ('vps', 'chrome'));

create index estudio_jobs_pending_executor on public.estudio_live_jobs (executor, scheduled_at, id)
  where status = 'scheduled';

create function public.estudio_live_claim(p_allow_public boolean, p_executor text)
returns setof public.estudio_live_jobs
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(53721009);

  if exists (select 1 from public.estudio_live_jobs where status in ('running', 'attention')) then
    return;
  end if;

  return query
    update public.estudio_live_jobs
      set status = 'running', started_at = now(), run_token = gen_random_uuid()
      where id = (
        select id from public.estudio_live_jobs
        where status = 'scheduled' and scheduled_at <= now()
          and executor = p_executor
          and (audience = 'practice' or p_allow_public)
        order by scheduled_at, id
        limit 1
        for update skip locked
      ) and status = 'scheduled'
      returning *;
end
$$;

revoke all on function public.estudio_live_claim(boolean, text) from public, anon, authenticated;
grant execute on function public.estudio_live_claim(boolean, text) to service_role;

-- Keep older deployments compatible without allowing their workers to reserve Chrome jobs.
create or replace function public.estudio_live_claim(p_allow_public boolean)
returns setof public.estudio_live_jobs
language sql
set search_path = ''
as $$
  select * from public.estudio_live_claim(p_allow_public, 'vps')
$$;
