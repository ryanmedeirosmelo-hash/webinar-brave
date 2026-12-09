create table public.estudio_live_jobs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 150),
  video_path text not null check (video_path ~ '^videos/[0-9a-f-]{36}\.(mp4|mov)$'),
  audience text not null check (audience in ('practice', 'public')),
  scheduled_at timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'running', 'attention', 'finished', 'failed', 'cancelled')),
  link text check (char_length(link) <= 550),
  link_title text check (char_length(link_title) <= 30),
  comment text check (char_length(comment) <= 2200),
  run_token uuid,
  started_at timestamptz,
  finished_at timestamptz,
  message text check (char_length(message) <= 300),
  created_at timestamptz not null default now()
);

create index estudio_jobs_pending on public.estudio_live_jobs (scheduled_at, id)
  where status = 'scheduled';
create unique index estudio_jobs_one_live on public.estudio_live_jobs ((true))
  where status in ('running', 'attention');

alter table public.estudio_live_jobs enable row level security;
revoke all on public.estudio_live_jobs from anon, authenticated;
grant select, insert, update on public.estudio_live_jobs to service_role;

insert into storage.buckets (id, name, public, allowed_mime_types)
values ('estudio-lives', 'estudio-lives', false, array['video/mp4', 'video/quicktime']);

create function public.estudio_live_claim(p_allow_public boolean)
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
          and (audience = 'practice' or p_allow_public)
        order by scheduled_at, id
        limit 1
        for update skip locked
      ) and status = 'scheduled'
      returning *;
end
$$;

revoke all on function public.estudio_live_claim(boolean) from public, anon, authenticated;
grant execute on function public.estudio_live_claim(boolean) to service_role;
