// Roda a migração real num Postgres embutido e confere a API com números calculados à mão.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { handleAnalytics, parseDate, percent } from "../src/lib/vsl/contract.ts";

const A = "a".repeat(24), B = "b".repeat(24), GONE = "c".repeat(24);
const db = new PGlite();
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let eventId = 1000;

const json = new Set(["p_meta", "p_events"]);
async function rpc(name, args) {
  const keys = Object.keys(args);
  const values = keys.map((k) => {
    const v = args[k];
    if (k === "p_events" && name === "vsl_event_totals") return v;
    return json.has(k) ? JSON.stringify(v) : v;
  });
  const { rows } = await db.query(
    `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, values);
  return rows[0].r;
}
const deps = {
  rpc,
  players: async () => (await db.query(
    "select id,name,pitch_time,duration,created_at::text from public.vsl_players where archived_at is null order by created_at desc")).rows,
};
const post = (path, body) => handleAnalytics(deps, { method: "POST", path, query: {}, body });
const get = (path, query = {}) => handleAnalytics(deps, { method: "GET", path, query, body: null });
const fails = (promise, status) => assert.rejects(promise, (e) => e.status === status);

const collect = (player, session, device, params, events, meta = {}) => rpc("vsl_collect", {
  p_player: player, p_session: uuid(session), p_device: uuid(device),
  p_meta: { domain: "site.com", params, country: "Brazil", device_type: "mobile", browser: "Chrome", os: "Android", ...meta },
  p_events: events.map(([type, position, at, id]) => ({ id: uuid(id ?? eventId++), type, position, at })),
});

const SP = "America/Sao_Paulo";
const base = { player_id: A, start_date: "2026-09-01 00:00:00", end_date: "2026-09-03 23:59:59", timezone: SP };

before(async () => {
  await db.exec("create role anon; create role authenticated; create role service_role;");
  await db.exec(readFileSync(new URL("../supabase/migrations/20270101155116_vsl.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("../supabase/migrations/20270101160937_vsl_clicks.sql", import.meta.url), "utf8"));
  await db.query(`insert into public.vsl_players(id,name,status,duration,pitch_time,created_at) values
    ($1,'Black Friday VSL','ready',100,62,'2026-08-31T15:00:00Z'),
    ($2,'Évora 50%','ready',200,0,'2026-08-20T15:00:00Z')`, [A, B]);
  await db.query(`insert into public.vsl_players(id,name,status,duration,archived_at) values ($1,'Arquivada','ready',100,now())`, [GONE]);

  // Dia 1 em São Paulo.
  // S1/D1: recarregou a página (2 views), 1 play, chegou a 63s (passou do pitch em 62).
  await collect(A, 1, 1, { utm_source: "facebook", ad_name: "x" }, [["viewed", 0, "2026-09-01T12:00:00Z"]]);
  await collect(A, 1, 1, { utm_source: "google" }, [
    ["viewed", 0, "2026-09-01T12:05:00Z"], ["started", 0, "2026-09-01T12:05:05Z"], ["progress", 63, "2026-09-01T12:06:10Z"]]);
  // S2/D1: mesmo aparelho em outra sessão, play, parou em 61s (antes do pitch, embora o passo de 5s seja 60).
  await collect(A, 2, 1, { utm_source: "facebook" }, [
    ["viewed", 0, "2026-09-01T15:00:00Z"], ["started", 0, "2026-09-01T15:00:01Z"], ["progress", 61, "2026-09-01T15:01:10Z"]]);
  // S3/D2: só viu, sem UTM, computador.
  await collect(A, 3, 2, {}, [["viewed", 0, "2026-09-01T16:00:00Z"]], { device_type: "desktop" });
  // Dia 2 em São Paulo só por causa do fuso: 02:30Z do dia 3 = 23:30 do dia 2.
  // S4/D3: terminou o vídeo; posição enviada além da duração é limitada a 100.
  await collect(A, 4, 3, { utm_source: "google" }, [
    ["viewed", 0, "2026-09-03T02:30:00Z"], ["started", 0, "2026-09-03T02:30:01Z"], ["finished", 9999, "2026-09-03T02:31:50Z"]]);
});

test("reenvio, ordem trocada e player arquivado não corrompem a sessão", async () => {
  const resend = [["viewed", 0, "2026-09-01T16:00:00Z", 1], ["progress", 5, "2026-09-01T16:00:05Z", 2]];
  await collect(B, 9, 9, {}, [["started", 0, "2026-09-01T16:00:01Z", 3], ["progress", 40, "2026-09-01T16:01:00Z", 4]]);
  await collect(B, 9, 9, {}, resend);
  await collect(B, 9, 9, {}, resend);
  const s = (await db.query("select * from public.vsl_sessions where player_id=$1", [B])).rows[0];
  assert.equal(s.max_position, 40);
  assert.equal(s.started, true);
  assert.equal(s.created_at.toISOString(), "2026-09-01T16:00:00.000Z");
  assert.equal((await db.query("select count(*)::int n from public.vsl_events where player_id=$1", [B])).rows[0].n, 2);
  assert.equal(await collect(GONE, 1, 1, {}, [["viewed", 0, "2026-09-01T12:00:00Z"]]), false);
});

test("sessions/stats: contagens, taxas em texto e campos do contrato", async () => {
  const r = await post("sessions/stats", base);
  // Plays: S1, S2, S4. Aparelhos: vistos D1,D2,D3; com play D1,D3 → 66,66 (truncado).
  // Engajamento: (60+60+100)/3/100 = 73,33. Pitch 62: S1 e S4 passaram; S2 não → 66,66.
  assert.deepEqual(r, {
    total_viewed: 5, total_viewed_session_uniq: 4, total_viewed_device_uniq: 3,
    total_started: 3, total_started_session_uniq: 3, total_started_device_uniq: 2,
    total_finished: 1, total_finished_session_uniq: 1, total_finished_device_uniq: 1,
    total_clicked: 0, total_clicked_session_uniq: 0, total_clicked_device_uniq: 0,
    engagement_rate: "73.33", total_over_pitch: 2, total_under_pitch: 1, over_pitch_rate: "66.66",
    play_rate: "66.66", total_conversions: 0, overall_conversion_rate: 0,
    total_amount_usd: 0, total_amount_brl: 0, total_amount_eur: 0,
  });
  assert.equal((await post("sessions/stats", { ...base, pitch_time: 90 })).over_pitch_rate, "33.33");
  assert.equal((await post("sessions/stats", { ...base, pitch_time: 0, video_duration: null })).total_over_pitch, 2);
  const noPitch = await post("sessions/stats", { ...base, player_id: B });
  assert.equal(noPitch.over_pitch_rate, "100");
});

test("sessions/stats_by_day: dia no fuso pedido, zeros e início na véspera da criação", async () => {
  const r = await post("sessions/stats_by_day", { ...base, start_date: "2026-08-01 00:00:00" });
  assert.deepEqual(r.map((d) => [d.date_key, d.total_viewed]),
    [["2026-08-30", 0], ["2026-08-31", 0], ["2026-09-01", 4], ["2026-09-02", 1], ["2026-09-03", 0]]);
  const utc = await post("sessions/stats_by_day", { ...base, timezone: undefined });
  assert.deepEqual(utc.map((d) => d.total_viewed), [4, 0, 1]);
});

test("stats_by_field: grupo sem valor aparece vazio; taxas são números", async () => {
  const r = await post("sessions/stats_by_field", { ...base, field: "device_type", video_duration: 100 });
  assert.deepEqual(r.map((x) => [x.grouped_field, x.total_viewed, x.play_rate]), [["mobile", 4, 100], ["desktop", 1, 0]]);
  const utm = await post("sessions/stats_by_field", { ...base, field: "utm_source", video_duration: 100 });
  assert.deepEqual(new Set(utm.map((x) => x.grouped_field)), new Set(["google", "facebook", ""]));
  const daily = await post("sessions/stats_by_field_by_day", { ...base, field: "country", video_duration: 100 });
  assert.deepEqual(daily.map((x) => [x.date_key, x.field, x.grouped_field, x.total_viewed]),
    [["2026-09-01", "country", "Brazil", 4], ["2026-09-02", "country", "Brazil", 1]]);
});

test("traffic_origin: último valor da sessão, engajamento inteiro e dia sem tráfego", async () => {
  const body = { ...base, video_duration: 100, pitch_time: 62 };
  const r = await post("traffic_origin/stats", { ...body, query_key: "utm_source" });
  // S1 entrou por facebook e voltou por google: conta uma vez, em google.
  assert.deepEqual(r.map((x) => [x.query_key, x.grouped_field, x.total_viewed_session_uniq, x.engagement_rate, x.over_pitch_rate]),
    [["utm_source", "google", 2, 80, 100], ["utm_source", "facebook", 1, 60, 0]]);
  const all = await post("traffic_origin/stats", body);
  assert.deepEqual(new Set(all.map((x) => x.query_key)), new Set(["utm_source", "ad_name"]));
  const daily = await post("traffic_origin/stats_by_day", { ...body, query_keys: ["utm_source"] });
  const last = daily.at(-1);
  assert.deepEqual([last.date_key, last.query_key, last.grouped_field, last.total_viewed], ["2026-09-03", "", "", 0]);
  assert.deepEqual(await post("traffic_origin/valid_utms", base), [{ utm_source: 3 }, { ad_name: 1 }]);
  await fails(post("traffic_origin/stats_by_day", { ...body, query_keys: [] }), 400);
});

test("times: curva em passos de 5s e separação por valor", async () => {
  const r = await post("times/user_engagement", { ...base, video_duration: 100 });
  assert.deepEqual(r, {
    grouped_timed: [{ timed: 60, total_users: 2 }, { timed: 100, total_users: 1 }],
    average_watched_time: 73.33, engagement_rate: 73.33,
  });
  // 100 passa de 30 + 60: a sessão sai da conta.
  assert.equal((await post("times/user_engagement", { ...base, video_duration: 30 })).average_watched_time, 60);
  assert.deepEqual(await post("times/user_engagement_by_day", { ...base, video_duration: 100 }), [
    { date: "2026-09-01", engagement_rate: 60 }, { date: "2026-09-02", engagement_rate: 100 }, { date: "2026-09-03", engagement_rate: 0 }]);
  assert.deepEqual(await post("times/user_engagement_by_field", { ...base, field: "utm_source", values: ["facebook", "no_attribution"] }), [
    { group_key: "facebook", group_values: [{ timed: 60, total_users: 1 }] }, { group_key: "no_attribution", group_values: [] }]);
  assert.deepEqual(await post("times/user_engagement_by_traffic_origin", { ...base, query_key: "utm_source", values: ["google"] }), [
    { group_key: "google", group_values: [{ timed: 60, totalUsers: 1 }, { timed: 100, totalUsers: 1 }] }]);
});

test("events: totais, por player, por dia e ranking", async () => {
  const at = { start_date: "2026-09-01 00:00:00", end_date: "2026-09-03 23:59:59" };
  assert.deepEqual(await post("events/total_by_company", { events: ["viewed", "clicked"], player_id: A, ...at }),
    [{ event: "viewed", total: 5, total_uniq_sessions: 4, total_uniq_device: 3 }]);
  assert.deepEqual((await post("events/total_by_company_players", { events: ["started"], ...at })).map((x) => [x.player_id, x.total]), [[A, 3], [B, 1]]);
  assert.deepEqual((await post("events/total_by_company_players", {
    events: ["started"], ...at, players_start_date: [{ player_id: A, start_date: "2026-09-02" }] })).map((x) => x.total), [1]);
  const day = await post("events/total_by_company_day", { ...base, events: ["started", "finished"] });
  assert.deepEqual(day.started, {
    events_by_day: [{ day: "2026-09-01", total: 2, total_uniq_device: 1, total_uniq_session: 2 },
      { day: "2026-09-02", total: 1, total_uniq_device: 1, total_uniq_session: 1 }],
    total_events: 3, total_uniq_device_events: 2, total_uniq_session_events: 3,
  });
  assert.equal(day.viewed, undefined);
  const [board] = await post("events/leaderboard", { company_id: "x", leaderboards: [{ leaderboard_limit: 1, event: "viewed", ...at }] });
  assert.deepEqual(board.leaderboards, [{ player_id: A, total_plays: 5, uniq_plays: 4, uniq_device_plays: 3 }]);
});

test("players/list e ao vivo", async () => {
  const names = async (q) => (await get("players/list", q)).map((p) => p.name);
  assert.deepEqual(await get("players/list", { name: " black ", name_match: "starts_with" }),
    [{ id: A, name: "Black Friday VSL", pitch_time: 62, duration: 100, created_at: "2026-08-31 15:00:00" }]);
  assert.deepEqual(await names({}), ["Black Friday VSL", "Évora 50%"]);
  assert.deepEqual(await names({ name: "évo" }), ["Évora 50%"]);
  assert.deepEqual(await names({ name: "evo" }), []);
  assert.deepEqual(await names({ name: "%%%" }), []);
  assert.deepEqual(await names({ end_date: "2026-08-25 00:00:00" }), ["Évora 50%"]);
  await fails(get("players/list", { name: "ab" }), 400);
  await fails(get("players/list", { name_match: "exact" }), 400);
  await collect(A, 50, 50, {}, [["viewed", 0, new Date().toISOString()]]);
  assert.deepEqual(await get("sessions/live_users", { player_id: A }), [{ domain: "site.com", live_users: 1 }]);
  await fails(get("sessions/live_users", { player_id: A, minutes: "721" }), 400);
});

test("player desconhecido ou arquivado: 200 com zeros ou lista vazia", async () => {
  for (const player_id of ["f".repeat(24), GONE]) {
    assert.equal((await post("sessions/stats", { ...base, player_id })).total_viewed, 0);
    assert.deepEqual(await post("sessions/stats_by_day", { ...base, player_id }), []);
    assert.deepEqual((await post("times/user_engagement", { ...base, player_id, video_duration: 10 })).grouped_timed, []);
    assert.deepEqual(await get("sessions/live_users", { player_id }), []);
  }
});

test("erros de parâmetro e rota", async () => {
  for (const change of [{ start_date: undefined }, { start_date: "01/09/2026" }, { start_date: "2026-02-31 00:00:00" },
    { end_date: "2026-08-01 00:00:00" }, { timezone: "Marte/Base" }, { timezone: "+03:00" }, { player_id: 3 }]) {
    await fails(post("sessions/stats", { ...base, ...change }), 400);
  }
  await fails(post("sessions/stats_by_field", { ...base, video_duration: 100, field: "senha" }), 400);
  await fails(post("conversions/video_timed", base), 404);
  await fails(post("constructor", base), 404);
  await fails(get("sessions/stats"), 404);
  await fails(post("sessions/stats", { ...base, start_date: undefined }).catch((e) => {
    assert.deepEqual(e.body, { error: "start_date is missing" }); throw e; }), 400);
});

test("datas e truncamento", () => {
  assert.equal(parseDate("2026-09-01 00:00:00", SP, "d").toISOString(), "2026-09-01T03:00:00.000Z");
  assert.equal(parseDate("2026-09-01 00:00:00 UTC", SP, "d").toISOString(), "2026-09-01T00:00:00.000Z");
  assert.equal(parseDate("2026-09-01T18:24:05.000+00:00", SP, "d").toISOString(), "2026-09-01T18:24:05.000Z");
  assert.equal(percent(160, 540), 29.62);
  assert.equal(percent(540, 1201), 44.96);
  assert.equal(percent(1, 0), 0);
});

test("cota: 429 com horário de liberação", async () => {
  await db.query("delete from public.vsl_api_usage");
  const { quotas: [q] } = await get("quota/usage");
  assert.deepEqual([q.queries.used, q.queries.limit, q.queries.remaining], [1, 120, 119]);
  await db.query("update public.vsl_api_usage set queries = 120");
  await assert.rejects(post("sessions/stats", base), (e) => e.status === 429 && e.body.code === 201 && e.body.details.remaining === 0);
  await db.query("delete from public.vsl_api_usage");
});

test("acesso público negado a tabelas e funções", async () => {
  const { rows } = await db.query(`select
    (select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'vsl_%'
      and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
        or not has_function_privilege('service_role',p.oid,'execute'))) as fn,
    (select count(*)::int from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'
      and (not c.relrowsecurity or has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'insert'))) as tb`);
  assert.deepEqual(rows[0], { fn: 0, tb: 0 });
});

test("cliques: totais, por dia, por segundo e por origem", async () => {
  // Período próprio, para não mudar os números acima. 02:30Z do dia 11 = dia 10 em São Paulo.
  await collect(A, 50, 50, { utm_source: "meta" }, [["viewed", 0, "2026-09-10T12:00:00Z"], ["started", 0, "2026-09-10T12:00:01Z"],
    ["clicked", 62, "2026-09-10T12:01:10Z"], ["clicked", 62, "2026-09-10T12:01:12Z", 777]]);
  await collect(A, 50, 50, {}, [["clicked", 62, "2026-09-10T12:01:12Z", 777]]);
  await collect(A, 51, 50, { utm_source: "meta" }, [["viewed", 0, "2026-09-11T02:29:00Z"], ["clicked", 0, "2026-09-11T02:30:00Z"]]);
  await collect(A, 52, 52, { utm_source: "google" }, [["viewed", 0, "2026-09-11T12:00:00Z"], ["started", 0, "2026-09-11T12:00:01Z"], ["clicked", 70, "2026-09-11T12:02:00Z"]]);
  const at = { player_id: A, start_date: "2026-09-10 00:00:00", end_date: "2026-09-11 23:59:59", timezone: SP };
  const clicks = (r) => [r.total_clicked, r.total_clicked_session_uniq, r.total_clicked_device_uniq];
  assert.deepEqual(clicks(await post("sessions/stats", at)), [4, 3, 2]);
  assert.deepEqual((await post("sessions/stats_by_day", at)).map((r) => [r.date_key, ...clicks(r)]), [["2026-09-10", 3, 2, 1], ["2026-09-11", 1, 1, 1]]);
  const origin = await post("traffic_origin/stats", { ...at, query_key: "utm_source", video_duration: 100 });
  assert.deepEqual(origin.map((r) => [r.grouped_field, ...clicks(r)]), [["meta", 3, 2, 1], ["google", 1, 1, 1]]);
  assert.deepEqual(await post("clicks/total_by_company_timed", at), [{ timed: 0, total_users: 1 }, { timed: 62, total_users: 2 }, { timed: 70, total_users: 1 }]);
  assert.deepEqual(await post("clicks/total_by_company_day", at), {
    events_by_day: [{ day: "2026-09-10", total: 3, total_uniq_device: 1, total_uniq_session: 2 }, { day: "2026-09-11", total: 1, total_uniq_device: 1, total_uniq_session: 1 }],
    total_events: 4, total_uniq_device_events: 2, total_uniq_session_events: 3,
  });
  assert.deepEqual(await post("events/total_by_company", { events: ["clicked"], player_id: A, start_date: "2026-09-10", end_date: "2026-09-12" }),
    [{ event: "clicked", total: 4, total_uniq_sessions: 3, total_uniq_device: 2 }]);
  assert.deepEqual(await post("clicks/total_by_company_timed", { ...at, player_id: GONE }), []);
});
