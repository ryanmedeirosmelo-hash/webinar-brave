-- VSL, etapa 2: cliques nos botões e nos links de checkout.
alter table public.vsl_events drop constraint vsl_events_type_check;
alter table public.vsl_events add constraint vsl_events_type_check
  check (type in ('viewed', 'started', 'paused', 'finished', 'clicked'));

-- Igual à versão anterior, com as colunas clicked*.
create or replace function public.vsl_stats(p_player text, p_start timestamptz, p_end timestamptz, p_pitch integer,
  p_max integer, p_tz text default 'UTC', p_by_day boolean default false,
  p_keys text[] default null, p_group text default 'none')
returns jsonb language sql stable security invoker
set search_path = '' set jit = off set work_mem = '32MB' as $$
  with dims as materialized (
    select s.session_id, s.created_at, s.started, s.max_position, d.key, d.value
    from public.vsl_sessions s cross join lateral public.vsl_dims(s, p_keys, p_group) d
    where s.player_id = p_player and s.created_at < p_end and s.last_seen_at >= p_start
  ), per_session as (
    -- Agregar por sessão e depois por aparelho evita seis count(distinct), que ordenam tudo.
    select case when p_by_day then (e.occurred_at at time zone p_tz)::date end as day, d.key, d.value,
      e.device_id, e.session_id,
      count(*) filter (where e.type = 'viewed') as viewed,
      count(*) filter (where e.type = 'started') as started,
      count(*) filter (where e.type = 'finished') as finished,
      count(*) filter (where e.type = 'clicked') as clicked
    from public.vsl_events e join dims d on d.session_id = e.session_id
    where e.player_id = p_player and e.occurred_at >= p_start and e.occurred_at < p_end and e.type <> 'paused'
    group by 1, 2, 3, 4, 5
  ), per_device as (
    select day, key, value, device_id,
      sum(viewed) as viewed, count(*) filter (where viewed > 0) as viewed_session,
      sum(started) as started, count(*) filter (where started > 0) as started_session,
      sum(finished) as finished, count(*) filter (where finished > 0) as finished_session,
      sum(clicked) as clicked, count(*) filter (where clicked > 0) as clicked_session
    from per_session group by 1, 2, 3, 4
  ), ev as (
    select day, key, value,
      sum(viewed) as viewed, sum(viewed_session) as viewed_session, count(*) filter (where viewed > 0) as viewed_device,
      sum(started) as started, sum(started_session) as started_session, count(*) filter (where started > 0) as started_device,
      sum(finished) as finished, sum(finished_session) as finished_session, count(*) filter (where finished > 0) as finished_device,
      sum(clicked) as clicked, sum(clicked_session) as clicked_session, count(*) filter (where clicked > 0) as clicked_device
    from per_device group by 1, 2, 3
  ), watched as (
    select case when p_by_day then (d.created_at at time zone p_tz)::date end as day, d.key, d.value,
      count(*) filter (where d.max_position <= p_max) as watched_sessions,
      sum(d.max_position / 5 * 5) filter (where d.max_position <= p_max) as watched_seconds,
      count(*) filter (where d.max_position >= p_pitch) as over_pitch,
      count(*) filter (where d.max_position < p_pitch) as under_pitch
    from dims d where d.started and d.created_at >= p_start
    group by 1, 2, 3
  ), merged as (
    select coalesce(ev.day, w.day) as day, coalesce(ev.key, w.key) as key, coalesce(ev.value, w.value) as value,
      coalesce(viewed, 0) as viewed, coalesce(viewed_session, 0) as viewed_session, coalesce(viewed_device, 0) as viewed_device,
      coalesce(started, 0) as started, coalesce(started_session, 0) as started_session, coalesce(started_device, 0) as started_device,
      coalesce(finished, 0) as finished, coalesce(finished_session, 0) as finished_session, coalesce(finished_device, 0) as finished_device,
      coalesce(clicked, 0) as clicked, coalesce(clicked_session, 0) as clicked_session, coalesce(clicked_device, 0) as clicked_device,
      coalesce(watched_sessions, 0) as watched_sessions, coalesce(watched_seconds, 0) as watched_seconds,
      coalesce(over_pitch, 0) as over_pitch, coalesce(under_pitch, 0) as under_pitch
    from ev full join watched w on ev.key = w.key and ev.value = w.value
      and coalesce(ev.day, date '0001-01-01') = coalesce(w.day, date '0001-01-01')
  )
  select coalesce(jsonb_agg(to_jsonb(m) order by m.day, m.key, m.viewed desc, m.value), '[]'::jsonb) from merged m;
$$;

-- Cliques em cada segundo do vídeo.
create function public.vsl_clicks_timed(p_player text, p_start timestamptz, p_end timestamptz)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.timed), '[]'::jsonb) from (
    select position as timed, count(*) as total_users from public.vsl_events
    where player_id = p_player and type = 'clicked' and occurred_at >= p_start and occurred_at < p_end
    group by position
  ) t;
$$;
revoke all on function public.vsl_clicks_timed(text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.vsl_clicks_timed(text, timestamptz, timestamptz) to service_role;
