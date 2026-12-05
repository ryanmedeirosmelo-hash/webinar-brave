-- Run after migration 20261205172650_chat_capture.sql in a disposable test database.
begin;
do $$
declare
  w uuid;
  captured uuid;
  expired uuid;
begin
  insert into public.webinars(slug, title, video_url, duration_seconds)
    values ('chat-capture-test-' || gen_random_uuid(), 'Test', '/test', 600) returning id into w;
  if (select chat_capture_enabled from public.webinars where id = w) then
    raise exception 'Capture must default to disabled';
  end if;
  insert into public.captured_chat_messages(webinar_id, session_start, at_seconds, author_name, message)
    values (w, now(), 42, 'Guest', 'Question') returning id into captured;
  insert into public.captured_chat_messages(webinar_id, session_start, at_seconds, author_name, message, created_at)
    values (w, now(), 43, 'Guest', 'Expired', now() - interval '8 days') returning id into expired;
  perform public.import_captured_chat(w, array[captured, expired]);
  perform public.import_captured_chat(w, array[captured]);
  if (select count(*) from public.chat_messages where webinar_id = w) <> 1 then
    raise exception 'Import must reject expired and duplicate messages';
  end if;
  if not exists (select 1 from public.chat_messages where webinar_id = w and at_seconds = 42 and author_name = 'Participante' and from_previous_session) then
    raise exception 'Imported messages must be labeled and anonymized';
  end if;
end;
$$;
rollback;
