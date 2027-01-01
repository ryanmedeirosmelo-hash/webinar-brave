-- VSL: players, sessões, eventos e consultas. Só o servidor (service_role) acessa.
create table public.vsl_players (
  id text primary key default substr(replace(gen_random_uuid()::text, '-', ''), 1, 24)
    check (id ~ '^[0-9a-f]{24}$'),
  name text not null check (length(trim(name)) between 1 and 128),
  status text not null default 'empty' check (status in ('empty', 'uploading', 'processing', 'ready', 'failed')),
  bunny_video_id uuid,
  playlist_url text,
  duration integer not null default 0 check (duration >= 0),
  aspect_ratio numeric not null default 1.7778 check (aspect_ratio between 0.2 and 5),
  pitch_time integer not null default 0 check (pitch_time >= 0),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  domains text[] not null default '{}',
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

create table public.vsl_sessions (
  player_id text not null references public.vsl_players(id) on delete restrict,
  session_id uuid not null,
  device_id uuid not null,
  domain text not null,
  params jsonb not null default '{}'::jsonb,
  country text,
  device_type text,
  os text,
  browser text,
  started boolean not null default false,
  max_position integer not null default 0 check (max_position >= 0),
  created_at timestamptz not null,
  last_seen_at timestamptz not null,
  primary key (player_id, session_id)
);
create index vsl_sessions_created on public.vsl_sessions(player_id, created_at);
create index vsl_sessions_live on public.vsl_sessions(player_id, last_seen_at);

create table public.vsl_events (
  id uuid primary key,
  player_id text not null,
  session_id uuid not null,
  device_id uuid not null,
  type text not null check (type in ('viewed', 'started', 'paused', 'finished')),
  position integer not null default 0 check (position >= 0),
  occurred_at timestamptz not null,
  foreign key (player_id, session_id) references public.vsl_sessions(player_id, session_id) on delete cascade
);
create index vsl_events_period on public.vsl_events(player_id, occurred_at);
create index vsl_events_session on public.vsl_events(player_id, session_id);

create table public.vsl_api_usage (
  minute timestamptz primary key,
  queries integer not null default 0
);

alter table public.vsl_players enable row level security;
alter table public.vsl_sessions enable row level security;
alter table public.vsl_events enable row level security;
alter table public.vsl_api_usage enable row level security;
revoke all on public.vsl_players, public.vsl_sessions, public.vsl_events, public.vsl_api_usage from anon, authenticated;
grant all on public.vsl_players, public.vsl_sessions, public.vsl_events, public.vsl_api_usage to service_role;

-- Grava um lote numa transação. Reenvio do mesmo lote não altera contagens.
-- Retorna false quando o player não existe ou foi arquivado.
create function public.vsl_collect(p_player text, p_session uuid, p_device uuid, p_meta jsonb, p_events jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  v_duration integer;
  v_position integer;
  v_first timestamptz;
  v_last timestamptz;
  v_started boolean;
begin
  select duration into v_duration from public.vsl_players where id = p_player and archived_at is null;
  if not found then return false; end if;

  select max((e->>'position')::integer), min((e->>'at')::timestamptz), max((e->>'at')::timestamptz),
    bool_or(e->>'type' = 'started')
  into v_position, v_first, v_last, v_started
  from jsonb_array_elements(p_events) e;
  if v_first is null then return true; end if;
  if v_duration > 0 then v_position := least(v_position, v_duration); end if;

  insert into public.vsl_sessions as s (player_id, session_id, device_id, domain, params, country,
    device_type, os, browser, started, max_position, created_at, last_seen_at)
  values (p_player, p_session, p_device, p_meta->>'domain', coalesce(p_meta->'params', '{}'::jsonb),
    p_meta->>'country', p_meta->>'device_type', p_meta->>'os', p_meta->>'browser',
    v_started, v_position, v_first, v_last)
  on conflict (player_id, session_id) do update set
    -- Um parâmetro repetido fica com o último valor recebido, como no VTurb.
    params = case when excluded.last_seen_at >= s.last_seen_at
      then s.params || excluded.params else excluded.params || s.params end,
    started = s.started or excluded.started,
    max_position = greatest(s.max_position, excluded.max_position),
    created_at = least(s.created_at, excluded.created_at),
    last_seen_at = greatest(s.last_seen_at, excluded.last_seen_at);

  insert into public.vsl_events (id, player_id, session_id, device_id, type, position, occurred_at)
  select (e->>'id')::uuid, p_player, p_session, p_device, e->>'type',
    case when v_duration > 0 then least((e->>'position')::integer, v_duration) else (e->>'position')::integer end,
    (e->>'at')::timestamptz
  from jsonb_array_elements(p_events) e
  where e->>'type' <> 'progress'
  on conflict (id) do nothing;
  return true;
end;
$$;

-- Dimensões de uma sessão. Sem SET, para o Postgres embutir a função na consulta em vez de
-- chamá-la linha a linha; não cita tabelas e as consultas que a usam já fixam o search_path.
--   none:   uma linha vazia (sem agrupamento)
--   field:  uma linha por chave pedida; sem valor vira texto vazio
--   params: uma linha por parâmetro de URL presente (p_keys nulo = todos)
create function public.vsl_dims(s public.vsl_sessions, p_keys text[], p_group text)
returns table(key text, value text) language sql stable security invoker as $$
  select '', '' where p_group = 'none'
  union all
  select k, coalesce(case k when 'country' then s.country when 'device_type' then s.device_type
    when 'browser' then s.browser when 'os' then s.os else s.params->>k end, '')
  from unnest(p_keys) k where p_group = 'field'
  union all
  select p.key, p.value from jsonb_each_text(s.params) p
  where p_group = 'params' and (p_keys is null or p.key = any(p_keys));
$$;

-- As consultas devolvem um único jsonb: a API do Supabase corta respostas em 1.000 linhas.
-- p_max: posição máxima aceita no engajamento (duração + 60s).
create function public.vsl_stats(p_player text, p_start timestamptz, p_end timestamptz, p_pitch integer,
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
      count(*) filter (where e.type = 'finished') as finished
    from public.vsl_events e join dims d on d.session_id = e.session_id
    where e.player_id = p_player and e.occurred_at >= p_start and e.occurred_at < p_end and e.type <> 'paused'
    group by 1, 2, 3, 4, 5
  ), per_device as (
    select day, key, value, device_id,
      sum(viewed) as viewed, count(*) filter (where viewed > 0) as viewed_session,
      sum(started) as started, count(*) filter (where started > 0) as started_session,
      sum(finished) as finished, count(*) filter (where finished > 0) as finished_session
    from per_session group by 1, 2, 3, 4
  ), ev as (
    select day, key, value,
      sum(viewed) as viewed, sum(viewed_session) as viewed_session, count(*) filter (where viewed > 0) as viewed_device,
      sum(started) as started, sum(started_session) as started_session, count(*) filter (where started > 0) as started_device,
      sum(finished) as finished, sum(finished_session) as finished_session, count(*) filter (where finished > 0) as finished_device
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
      coalesce(watched_sessions, 0) as watched_sessions, coalesce(watched_seconds, 0) as watched_seconds,
      coalesce(over_pitch, 0) as over_pitch, coalesce(under_pitch, 0) as under_pitch
    from ev full join watched w on ev.key = w.key and ev.value = w.value
      and coalesce(ev.day, date '0001-01-01') = coalesce(w.day, date '0001-01-01')
  )
  select coalesce(jsonb_agg(to_jsonb(m) order by m.day, m.key, m.viewed desc, m.value), '[]'::jsonb) from merged m;
$$;

-- Onde cada sessão parou, em passos de 5 segundos.
create function public.vsl_timed(p_player text, p_start timestamptz, p_end timestamptz, p_max integer,
  p_tz text default 'UTC', p_by_day boolean default false, p_keys text[] default null, p_group text default 'none')
returns jsonb language sql stable security invoker
set search_path = '' set jit = off set work_mem = '32MB' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.day, t.value, t.timed), '[]'::jsonb) from (
    select case when p_by_day then (s.created_at at time zone p_tz)::date end as day, d.key, d.value,
      s.max_position / 5 * 5 as timed, count(*) as total
    from public.vsl_sessions s cross join lateral public.vsl_dims(s, p_keys, p_group) d
    where s.player_id = p_player and s.started and s.max_position <= p_max
      and s.created_at >= p_start and s.created_at < p_end
    group by 1, 2, 3, 4
  ) t;
$$;

create function public.vsl_event_totals(p_events text[], p_start timestamptz, p_end timestamptz,
  p_player text default null, p_tz text default 'UTC', p_by_player boolean default false, p_by_day boolean default false)
returns jsonb language sql stable security invoker
set search_path = '' set jit = off set work_mem = '32MB' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.day, t.event, t.total desc, t.player_id), '[]'::jsonb) from (
    select case when p_by_day then (e.occurred_at at time zone p_tz)::date end as day,
      case when p_by_player then e.player_id end as player_id, e.type as event,
      count(*) as total, count(distinct e.session_id) as sessions, count(distinct e.device_id) as devices
    from public.vsl_events e join public.vsl_players p on p.id = e.player_id and p.archived_at is null
    where e.type = any(p_events) and (p_player is null or e.player_id = p_player)
      and e.occurred_at >= p_start and e.occurred_at < p_end
    group by 1, 2, 3
  ) t;
$$;

create function public.vsl_live(p_player text, p_minutes integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(t) order by t.live_users desc, t.domain), '[]'::jsonb) from (
    select domain, count(distinct device_id) as live_users from public.vsl_sessions
    where player_id = p_player and last_seen_at >= now() - make_interval(mins => p_minutes)
    group by domain
  ) t;
$$;

create function public.vsl_param_keys(p_player text, p_start timestamptz, p_end timestamptz)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(t.key, t.total) order by t.total desc, t.key), '[]'::jsonb) from (
    select k.key, count(*) as total from public.vsl_sessions s cross join lateral jsonb_object_keys(s.params) k(key)
    where s.player_id = p_player and s.created_at >= p_start and s.created_at < p_end
    group by k.key
  ) t;
$$;

-- Soma p_cost ao minuto corrente (0 = apenas consulta) e devolve o uso.
create function public.vsl_api_hit(p_cost integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_minute timestamptz := date_trunc('minute', now());
  v_used integer;
begin
  insert into public.vsl_api_usage as u (minute, queries) values (v_minute, p_cost)
  on conflict (minute) do update set queries = u.queries + excluded.queries
  returning queries into v_used;
  delete from public.vsl_api_usage where minute < v_minute - interval '1 day';
  return jsonb_build_object('used', v_used, 'starts_at', v_minute);
end;
$$;

revoke all on function public.vsl_collect(text, uuid, uuid, jsonb, jsonb),
  public.vsl_dims(public.vsl_sessions, text[], text),
  public.vsl_stats(text, timestamptz, timestamptz, integer, integer, text, boolean, text[], text),
  public.vsl_timed(text, timestamptz, timestamptz, integer, text, boolean, text[], text),
  public.vsl_event_totals(text[], timestamptz, timestamptz, text, text, boolean, boolean),
  public.vsl_live(text, integer), public.vsl_param_keys(text, timestamptz, timestamptz),
  public.vsl_api_hit(integer) from public, anon, authenticated;
grant execute on function public.vsl_collect(text, uuid, uuid, jsonb, jsonb),
  public.vsl_dims(public.vsl_sessions, text[], text),
  public.vsl_stats(text, timestamptz, timestamptz, integer, integer, text, boolean, text[], text),
  public.vsl_timed(text, timestamptz, timestamptz, integer, text, boolean, text[], text),
  public.vsl_event_totals(text[], timestamptz, timestamptz, text, text, boolean, boolean),
  public.vsl_live(text, integer), public.vsl_param_keys(text, timestamptz, timestamptz),
  public.vsl_api_hit(integer) to service_role;
