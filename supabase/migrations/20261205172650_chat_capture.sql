-- Applied to webinar_brave via Supabase on 2026-12-05.
alter table public.webinars add column if not exists chat_capture_enabled boolean not null default false;
alter table public.chat_messages add column if not exists from_previous_session boolean not null default false;

create table if not exists public.captured_chat_messages (
  id uuid primary key default gen_random_uuid(),
  webinar_id uuid not null references public.webinars(id) on delete cascade,
  session_start timestamptz not null,
  at_seconds integer not null check (at_seconds >= 0),
  author_name text not null check (char_length(author_name) between 1 and 100),
  message text not null check (char_length(message) between 1 and 200),
  created_at timestamptz not null default now(),
  imported_at timestamptz
);
alter table public.captured_chat_messages enable row level security;
revoke all on public.captured_chat_messages from anon, authenticated;
grant select, insert, update, delete on public.captured_chat_messages to service_role;
create index if not exists captured_chat_expiry_idx on public.captured_chat_messages(created_at);
create index if not exists captured_chat_webinar_idx on public.captured_chat_messages(webinar_id, created_at desc);

create extension if not exists pg_cron;
select cron.schedule('expire-captured-chat', '* * * * *',
  $$delete from public.captured_chat_messages where created_at <= now() - interval '7 days'$$);

create or replace function public.import_captured_chat(p_webinar uuid, p_ids uuid[])
returns void language sql security invoker set search_path = '' as $$
  with picked as (
    update public.captured_chat_messages set imported_at = now()
    where webinar_id = p_webinar and id = any(p_ids) and imported_at is null
      and created_at > now() - interval '7 days'
    returning webinar_id, at_seconds, message
  )
  insert into public.chat_messages (webinar_id, at_seconds, author_name, message, from_previous_session)
  select webinar_id, at_seconds, 'Participante', message, true from picked;
$$;
revoke all on function public.import_captured_chat(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.import_captured_chat(uuid, uuid[]) to service_role;
