// Contrato da Analytics API v1 do VTurb sobre os dados das VSLs próprias.
// Sem dependência do Next nem do Supabase: os testes rodam isto contra um Postgres.
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { z } from "zod";

export type VslPlayerRow = { id: string; name: string; pitch_time: number; duration: number; created_at: string };
export type VslDeps = {
  /** Players não arquivados. */
  players: () => Promise<VslPlayerRow[]>;
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
};
export type AnalyticsRequest = { method: string; path: string; query: Record<string, string>; body: unknown };

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown) {
    super(`API ${status}`);
    this.status = status;
    this.body = body;
  }
}
const bad = (error: string) => new ApiError(400, { error });
const notFound = () => new ApiError(404, { error_msg: "404 Route Not Found" });

export const QUERIES_PER_MINUTE = 120;
/** Não há várias empresas aqui; o campo existe só pelo formato. */
const COMPANY_ID = "vsl";
/** Sessão mais de 60s além da duração informada fica fora do engajamento. */
const DURATION_TOLERANCE = 60;
const MAX_DAYS = 3700;

export type StatsRow = {
  day: string | null; key: string; value: string;
  viewed: number; viewed_session: number; viewed_device: number;
  started: number; started_session: number; started_device: number;
  finished: number; finished_session: number; finished_device: number;
  clicked: number; clicked_session: number; clicked_device: number;
  watched_sessions: number; watched_seconds: number; over_pitch: number; under_pitch: number;
};
type TimedRow = { day: string | null; key: string; value: string; timed: number; total: number };
type EventRow = { day: string | null; player_id: string | null; event: string; total: number; sessions: number; devices: number };

const EMPTY: StatsRow = {
  day: null, key: "", value: "", viewed: 0, viewed_session: 0, viewed_device: 0,
  started: 0, started_session: 0, started_device: 0, finished: 0, finished_session: 0, finished_device: 0,
  clicked: 0, clicked_session: 0, clicked_device: 0, watched_sessions: 0, watched_seconds: 0, over_pitch: 0, under_pitch: 0,
};

/** Percentual truncado (não arredondado) em duas casas. Recebe inteiros. */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.floor((part * 10000) / whole) / 100 : 0;
}

export function rates(r: StatsRow, duration: number) {
  return {
    engagement: percent(r.watched_seconds, r.watched_sessions * duration),
    overPitch: percent(r.over_pitch, r.over_pitch + r.under_pitch),
    play: percent(r.started_device, r.viewed_device),
  };
}

/** `text`: taxas como texto (sessions/stats). `origin`: regras de traffic_origin. */
function stats(r: StatsRow, duration: number, format: "text" | "number" | "origin") {
  const rate = rates(r, duration);
  const out = (n: number) => (format === "text" ? String(n) : n);
  return {
    total_viewed: r.viewed,
    total_viewed_session_uniq: r.viewed_session,
    total_viewed_device_uniq: r.viewed_device,
    total_started: r.started,
    total_started_session_uniq: r.started_session,
    total_started_device_uniq: r.started_device,
    total_finished: r.finished,
    total_finished_session_uniq: r.finished_session,
    total_finished_device_uniq: r.finished_device,
    total_clicked: r.clicked,
    total_clicked_session_uniq: r.clicked_session,
    total_clicked_device_uniq: r.clicked_device,
    engagement_rate: format === "origin" ? Math.floor(rate.engagement) : out(rate.engagement),
    total_over_pitch: r.over_pitch,
    total_under_pitch: r.under_pitch,
    over_pitch_rate: out(rate.overPitch),
    play_rate: format === "origin" ? Math.min(rate.play, 100) : out(rate.play),
    total_conversions: 0,
    overall_conversion_rate: 0,
    total_amount_usd: 0,
    total_amount_brl: 0,
    total_amount_eur: 0,
  };
}

// ── Entrada ────────────────────────────────────────────────────────────────

const int = (max: number) => z.coerce.number().int().min(0).max(max);
const seconds = int(86_400);
const playerId = z.string().min(1).max(64);
const text = z.string().min(1).max(200);
const list = z.array(text).min(1).max(100);
const date = z.string().min(1).max(40);
const timezone = z.string().default("UTC").refine((tz) => {
  // "+03:00" tem sinal invertido no Postgres; só nomes IANA são aceitos.
  if (!/^[A-Za-z]/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "must be a valid IANA time zone");
const EVENTS = ["viewed", "started", "finished", "paused", "clicked"] as const;
const events = z.array(z.enum(EVENTS)).min(1).max(10);
/** Nulo equivale a ausente, como em clientes que sempre enviam todas as chaves. */
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === null ? undefined : v), schema.optional());

const period = { player_id: playerId, start_date: date, end_date: date, timezone };
const measures = { video_duration: optional(seconds), pitch_time: optional(seconds) };
const FIELDS = /^(country|browser|device_type|os|utm_[a-z0-9_]{1,60}|src|sck|xcod)$/;
const field = z.string().regex(FIELDS, "is not a supported field");

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const name = issue.path.join(".") || "body";
  const missing = issue.code === "invalid_type" && /undefined|NaN/.test(issue.message);
  throw bad(missing ? `${name} is missing` : `${name} is invalid: ${issue.message}`);
}

/** Aceita "YYYY-MM-DD HH:MM:SS", só a data, ISO 8601 e o sufixo " UTC". */
export function parseDate(raw: string, tz: string, name: string, endOfDay = false): Date {
  const value = raw.trim();
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?))?\s*(UTC|Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  const error = bad(`${name} is invalid, expected YYYY-MM-DD HH:MM:SS`);
  if (!m) throw error;
  const day = new Date(`${m[1]}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== m[1]) throw error;
  const local = `${m[1]}T${m[2] ?? (endOfDay ? "23:59:59" : "00:00:00")}`;
  const parsed = m[3]
    ? new Date(local + (/^(UTC|Z)$/.test(m[3]) ? "Z" : m[3].replace(/^([+-]\d{2}):?(\d{2})$/, "$1:$2")))
    : fromZonedTime(local, tz);
  if (Number.isNaN(parsed.getTime())) throw error;
  return parsed;
}

/** Período com fim exclusivo; o segundo final pedido entra inteiro. */
export function range(start: string, end: string | undefined, tz: string) {
  const from = parseDate(start, tz, "start_date");
  const to = end ? parseDate(end, tz, "end_date", true) : new Date();
  if (to < from) throw bad("end_date must be after start_date");
  return { start: from, end: new Date(Math.floor(to.getTime() / 1000) * 1000 + 1000) };
}

export function days(start: Date, end: Date, tz: string): string[] {
  const last = formatInTimeZone(new Date(end.getTime() - 1), tz, "yyyy-MM-dd");
  const out: string[] = [];
  const cursor = new Date(formatInTimeZone(start, tz, "yyyy-MM-dd") + "T00:00:00Z");
  for (let day = cursor.toISOString().slice(0, 10); day <= last; day = cursor.toISOString().slice(0, 10)) {
    if (out.length >= MAX_DAYS) throw bad("the date range is too long");
    out.push(day);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

// ── Consultas ──────────────────────────────────────────────────────────────

type StatsQuery = {
  player: string; start: Date; end: Date; duration: number; pitch: number;
  tz?: string; byDay?: boolean; keys?: string[] | null; group?: "none" | "field" | "params";
};
export async function queryStats(deps: Pick<VslDeps, "rpc">, q: StatsQuery): Promise<StatsRow[]> {
  return (await deps.rpc("vsl_stats", {
    p_player: q.player, p_start: q.start.toISOString(), p_end: q.end.toISOString(),
    p_pitch: q.pitch, p_max: q.duration + DURATION_TOLERANCE, p_tz: q.tz ?? "UTC",
    p_by_day: q.byDay ?? false, p_keys: q.keys ?? null, p_group: q.group ?? "none",
  })) as StatsRow[];
}
export async function queryTimed(deps: Pick<VslDeps, "rpc">, q: Omit<StatsQuery, "pitch">): Promise<TimedRow[]> {
  return (await deps.rpc("vsl_timed", {
    p_player: q.player, p_start: q.start.toISOString(), p_end: q.end.toISOString(),
    p_max: q.duration + DURATION_TOLERANCE, p_tz: q.tz ?? "UTC",
    p_by_day: q.byDay ?? false, p_keys: q.keys ?? null, p_group: q.group ?? "none",
  })) as TimedRow[];
}

/** Linhas dos dias do período, com zero onde não houve tráfego. */
export function fillDays(rows: StatsRow[], start: Date, end: Date, tz: string, createdAt: string): StatsRow[] {
  const dayBefore = new Date(new Date(createdAt).getTime() - 86_400_000);
  const from = start > dayBefore ? start : dayBefore;
  if (from >= end) return [];
  const byDay = new Map<string, StatsRow[]>();
  for (const row of rows) byDay.set(row.day!, [...(byDay.get(row.day!) ?? []), row]);
  return days(from, end, tz).flatMap((day) => byDay.get(day) ?? [{ ...EMPTY, day }]);
}

/** Cliques por segundo do vídeo. */
export async function queryClicks(deps: Pick<VslDeps, "rpc">, player: string, start: Date, end: Date) {
  return (await deps.rpc("vsl_clicks_timed", {
    p_player: player, p_start: start.toISOString(), p_end: end.toISOString(),
  })) as { timed: number; total_users: number }[];
}

type Handler = (deps: VslDeps, input: unknown) => Promise<unknown>;

async function findPlayer(deps: VslDeps, id: string) {
  return (await deps.players()).find((p) => p.id === id) ?? null;
}

const sessionStats = z.object({ ...period, ...measures });
const fieldStats = z.object({ ...period, ...measures, video_duration: seconds, field });
const origin = { ...period, ...measures, video_duration: seconds };

function statsByField(byDay: boolean): Handler {
  return async (deps, input) => {
    const q = parse(fieldStats, input);
    const at = range(q.start_date, q.end_date, q.timezone);
    const player = await findPlayer(deps, q.player_id);
    if (!player) return [];
    const duration = q.video_duration || player.duration;
    const rows = await queryStats(deps, {
      player: player.id, ...at, duration, pitch: q.pitch_time || player.pitch_time,
      tz: q.timezone, byDay, keys: [q.field], group: "field",
    });
    return rows.map((r) => ({
      ...(byDay ? { date_key: r.day, field: q.field } : {}),
      grouped_field: r.value, ...stats(r, duration, "number"),
    }));
  };
}

function engagementByValue(input: {
  player_id: string; start_date: string; end_date: string; timezone: string; values: string[];
}, key: string, count: "total_users" | "totalUsers"): (deps: VslDeps) => Promise<unknown> {
  return async (deps) => {
    const at = range(input.start_date, input.end_date, input.timezone);
    const player = await findPlayer(deps, input.player_id);
    const rows = player
      ? await queryTimed(deps, { player: player.id, ...at, duration: player.duration || 86_400, keys: [key], group: "field" })
      : [];
    return [...new Set(input.values)].map((value) => ({
      group_key: value,
      group_values: rows.filter((r) => r.value === (value === "no_attribution" ? "" : value))
        .map((r) => ({ timed: r.timed, [count]: r.total })),
    }));
  };
}

async function eventTotals(deps: VslDeps, args: {
  events: string[]; start: Date; end: Date; player?: string; tz?: string; byPlayer?: boolean; byDay?: boolean;
}) {
  return (await deps.rpc("vsl_event_totals", {
    p_events: args.events, p_start: args.start.toISOString(), p_end: args.end.toISOString(),
    p_player: args.player ?? null, p_tz: args.tz ?? "UTC",
    p_by_player: args.byPlayer ?? false, p_by_day: args.byDay ?? false,
  })) as EventRow[];
}
const total = (r: EventRow) => ({
  event: r.event, total: r.total, total_uniq_sessions: r.sessions, total_uniq_device: r.devices,
});
/** Totais por dia de um evento, no formato EventGroup do VTurb. */
function eventGroup(event: string, daily: EventRow[], totals: EventRow[]) {
  const sum = totals.find((r) => r.event === event);
  return {
    events_by_day: daily.filter((r) => r.event === event).map((r) => ({
      day: r.day, total: r.total, total_uniq_device: r.devices, total_uniq_session: r.sessions,
    })),
    total_events: sum?.total ?? 0,
    total_uniq_device_events: sum?.devices ?? 0,
    total_uniq_session_events: sum?.sessions ?? 0,
  };
}
const EPOCH = "1970-01-01 00:00:00";

const ROUTES: Record<string, Handler> = {
  "GET players/list": async (deps, input) => {
    const q = parse(z.object({
      start_date: optional(date), end_date: optional(date), timezone,
      name: optional(z.string().trim().min(3).max(128)),
      name_match: optional(z.enum(["contains", "starts_with", "ends_with", "exact"])),
    }), input);
    if (q.name_match && !q.name) throw bad("name_match requires name");
    const at = range(q.start_date ?? EPOCH, q.end_date ?? "9999-12-31 23:59:59", q.timezone);
    const fold = (s: string) => s.normalize("NFC").toLowerCase();
    const wanted = q.name ? fold(q.name) : "";
    const matches = {
      contains: (s: string) => s.includes(wanted), starts_with: (s: string) => s.startsWith(wanted),
      ends_with: (s: string) => s.endsWith(wanted), exact: (s: string) => s === wanted,
    }[q.name_match ?? "contains"];
    return (await deps.players())
      .filter((p) => {
        const created = new Date(p.created_at);
        return created >= at.start && created < at.end && matches(fold(p.name));
      })
      .map((p) => ({
        id: p.id, name: p.name, pitch_time: p.pitch_time, duration: p.duration,
        created_at: formatInTimeZone(new Date(p.created_at), "UTC", "yyyy-MM-dd HH:mm:ss"),
      }));
  },

  "POST sessions/stats": async (deps, input) => {
    const q = parse(sessionStats, input);
    const at = range(q.start_date, q.end_date, q.timezone);
    const player = await findPlayer(deps, q.player_id);
    if (!player) return stats(EMPTY, 0, "text");
    const duration = q.video_duration || player.duration;
    const [row] = await queryStats(deps, {
      player: player.id, ...at, duration, pitch: q.pitch_time || player.pitch_time,
    });
    return stats(row ?? EMPTY, duration, "text");
  },

  "POST sessions/stats_by_day": async (deps, input) => {
    const q = parse(sessionStats, input);
    const at = range(q.start_date, q.end_date, q.timezone);
    const player = await findPlayer(deps, q.player_id);
    if (!player) return [];
    const duration = q.video_duration || player.duration;
    const rows = await queryStats(deps, {
      player: player.id, ...at, duration, pitch: q.pitch_time || player.pitch_time, tz: q.timezone, byDay: true,
    });
    return fillDays(rows, at.start, at.end, q.timezone, player.created_at)
      .map((r) => ({ date_key: r.day, ...stats(r, duration, "text") }));
  },

  "POST sessions/stats_by_field": statsByField(false),
  "POST sessions/stats_by_field_by_day": statsByField(true),

  "GET sessions/live_users": async (deps, input) => {
    const q = parse(z.object({ player_id: playerId, minutes: z.coerce.number().int().min(1).max(720).default(1) }), input);
    if (!(await findPlayer(deps, q.player_id))) return [];
    return deps.rpc("vsl_live", { p_player: q.player_id, p_minutes: q.minutes });
  },

  "POST times/user_engagement": async (deps, input) => {
    const q = parse(z.object({ ...period, video_duration: seconds.min(1) }), input);
    const at = range(q.start_date, q.end_date, q.timezone);
    const player = await findPlayer(deps, q.player_id);
    const rows = player ? await queryTimed(deps, { player: player.id, ...at, duration: q.video_duration }) : [];
    const sessions = rows.reduce((sum, r) => sum + r.total, 0);
    const watched = rows.reduce((sum, r) => sum + r.timed * r.total, 0);
    return {
      grouped_timed: rows.map((r) => ({ timed: r.timed, total_users: r.total })),
      average_watched_time: sessions ? Math.floor((watched * 100) / sessions) / 100 : 0,
      engagement_rate: percent(watched, sessions * q.video_duration),
    };
  },

  "POST times/user_engagement_by_day": async (deps, input) => {
    const q = parse(z.object({ ...period, video_duration: seconds.min(1) }), input);
    const at = range(q.start_date, q.end_date, q.timezone);
    const player = await findPlayer(deps, q.player_id);
    if (!player) return [];
    const rows = await queryStats(deps, {
      player: player.id, ...at, duration: q.video_duration, pitch: 0, tz: q.timezone, byDay: true,
    });
    return fillDays(rows, at.start, at.end, q.timezone, player.created_at)
      .map((r) => ({ date: r.day, engagement_rate: rates(r, q.video_duration).engagement }));
  },

  "POST times/user_engagement_by_field": async (deps, input) => {
    const q = parse(z.object({ ...period, field, values: list }), input);
    return engagementByValue(q, q.field, "total_users")(deps);
  },
  "POST times/user_engagement_by_traffic_origin": async (deps, input) => {
    const q = parse(z.object({ ...period, query_key: text, values: list }), input);
    // "country" é coluna da sessão; aqui a chave é sempre um parâmetro de URL.
    if (/^(country|browser|device_type|os)$/.test(q.query_key)) throw bad("query_key must be a URL parameter");
    return engagementByValue(q, q.query_key, "totalUsers")(deps);
  },

  "POST events/total_by_company": async (deps, input) => {
    const q = parse(z.object({
      events, player_id: optional(playerId), start_date: optional(date), end_date: optional(date),
    }), input);
    const at = range(q.start_date ?? EPOCH, q.end_date, "UTC");
    return (await eventTotals(deps, { events: q.events, ...at, player: q.player_id })).map(total);
  },

  "POST events/total_by_company_players": async (deps, input) => {
    const q = parse(z.object({
      events, start_date: optional(date), end_date: optional(date), timezone,
      players_start_date: optional(z.array(z.object({
        player_id: playerId, start_date: optional(date), end_date: optional(date),
      })).min(1).max(100)),
    }), input);
    const periods = q.players_start_date ?? [{ player_id: undefined, start_date: undefined, end_date: undefined }];
    const rows = await Promise.all(periods.map((p) => eventTotals(deps, {
      events: q.events, player: p.player_id, byPlayer: true,
      ...range(p.start_date ?? q.start_date ?? EPOCH, p.end_date ?? q.end_date, q.timezone),
    })));
    return rows.flat().map((r) => ({ player_id: r.player_id, ...total(r) }));
  },

  "POST events/total_by_company_day": async (deps, input) => {
    const q = parse(z.object({
      player_id: playerId, events: z.array(z.enum(["started", "finished", "viewed"])).min(1).max(3),
      start_date: optional(date), end_date: optional(date), timezone,
    }), input);
    const args = {
      events: q.events, player: q.player_id, tz: q.timezone, ...range(q.start_date ?? EPOCH, q.end_date, q.timezone),
    };
    const [daily, totals] = await Promise.all([eventTotals(deps, { ...args, byDay: true }), eventTotals(deps, args)]);
    return {
      company_id: COMPANY_ID, player_id: q.player_id,
      ...Object.fromEntries([...new Set(q.events)].map((event) => [event, eventGroup(event, daily, totals)])),
    };
  },

  "POST events/leaderboard": async (deps, input) => {
    const q = parse(z.object({
      company_id: optional(z.string()), timezone,
      leaderboards: z.array(z.object({
        leaderboard_limit: z.coerce.number().int().min(1).max(1000), start_date: date,
        end_date: optional(date), event: z.enum(EVENTS).default("started"),
      })).min(1).max(20),
    }), input);
    return Promise.all(q.leaderboards.map(async (b) => ({
      leaderboard_name: `top_${b.leaderboard_limit}_${b.event}`,
      event: b.event,
      leaderboards: (await eventTotals(deps, {
        events: [b.event], byPlayer: true, ...range(b.start_date, b.end_date, q.timezone),
      })).slice(0, b.leaderboard_limit).map((r) => ({
        player_id: r.player_id, total_plays: r.total, uniq_plays: r.sessions, uniq_device_plays: r.devices,
      })),
    })));
  },

  "POST clicks/total_by_company_timed": async (deps, input) => {
    const q = parse(z.object(period), input);
    const at = range(q.start_date, q.end_date, q.timezone);
    return (await findPlayer(deps, q.player_id)) ? queryClicks(deps, q.player_id, at.start, at.end) : [];
  },
  "POST clicks/total_by_company_day": async (deps, input) => {
    const q = parse(z.object(period), input);
    const args = { events: ["clicked"], player: q.player_id, tz: q.timezone, ...range(q.start_date, q.end_date, q.timezone) };
    const [daily, totals] = await Promise.all([eventTotals(deps, { ...args, byDay: true }), eventTotals(deps, args)]);
    return eventGroup("clicked", daily, totals);
  },

  "POST traffic_origin/stats": async (deps, input) => {
    const q = parse(z.object({ ...origin, query_key: optional(text), query_keys: optional(list) }), input);
    const at = range(q.start_date, q.end_date, q.timezone);
    if (!(await findPlayer(deps, q.player_id))) return [];
    const rows = await queryStats(deps, {
      player: q.player_id, ...at, duration: q.video_duration, pitch: q.pitch_time ?? 0,
      keys: q.query_keys ?? (q.query_key ? [q.query_key] : null), group: "params",
    });
    return rows.map((r) => ({ query_key: r.key, grouped_field: r.value, ...stats(r, q.video_duration, "origin") }));
  },

  "POST traffic_origin/stats_by_day": async (deps, input) => {
    const q = parse(z.object({ ...origin, query_keys: list }), input);
    const at = range(q.start_date, q.end_date, q.timezone);
    const player = await findPlayer(deps, q.player_id);
    if (!player) return [];
    const rows = await queryStats(deps, {
      player: player.id, ...at, duration: q.video_duration, pitch: q.pitch_time ?? 0,
      tz: q.timezone, byDay: true, keys: q.query_keys, group: "params",
    });
    return fillDays(rows, at.start, at.end, q.timezone, player.created_at).map((r) => ({
      date_key: r.day, query_key: r.key, grouped_field: r.value, ...stats(r, q.video_duration, "origin"),
    }));
  },

  "POST traffic_origin/valid_utms": async (deps, input) => {
    const q = parse(z.object({ ...period, end_date: optional(date) }), input);
    const at = range(q.start_date, q.end_date, q.timezone);
    if (!(await findPlayer(deps, q.player_id))) return [];
    return deps.rpc("vsl_param_keys", { p_player: q.player_id, p_start: at.start.toISOString(), p_end: at.end.toISOString() });
  },
};

export async function handleAnalytics(deps: VslDeps, request: AnalyticsRequest): Promise<unknown> {
  const route = `${request.method} ${request.path}`;
  const isQuota = route === "GET quota/usage";
  if (!isQuota && !Object.hasOwn(ROUTES, route)) throw notFound();

  const usage = (await deps.rpc("vsl_api_hit", { p_cost: 1 })) as { used: number; starts_at: string };
  const starts = new Date(usage.starts_at);
  const ends = new Date(starts.getTime() + 60_000);
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const used = Math.min(usage.used, QUERIES_PER_MINUTE);
  const remaining = QUERIES_PER_MINUTE - used;

  if (usage.used > QUERIES_PER_MINUTE) {
    throw new ApiError(429, {
      error: "Query quota exceeded for this API key. Please retry in a few moments.",
      code: 201,
      details: {
        limit_kind: "queries", used, limit: QUERIES_PER_MINUTE, remaining, interval_seconds: 60, resets_at: iso(ends),
      },
    });
  }
  if (isQuota) {
    return {
      quotas: [{
        interval_seconds: 60, interval_starts_at: iso(starts), interval_ends_at: iso(ends),
        queries: { used, limit: QUERIES_PER_MINUTE, remaining, note: "Each request counts as one query." },
        read_bytes: { used: 0, limit: null, remaining: null },
      }],
    };
  }
  return ROUTES[route](deps, request.method === "GET" ? request.query : request.body ?? {});
}
