import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ADMIN_TIMEZONE } from "@/lib/brand";
import { supabaseAdmin } from "@/lib/supabase/server";
import { fillDays, percent, queryClicks, queryStats, queryTimed, rates, type StatsRow } from "@/lib/vsl/contract";
import { PRESETS, readPeriod } from "@/lib/vsl/period";
import { vslDeps } from "@/lib/vsl/server";
import { formatClock } from "@/lib/vsl/settings";
import { card, count, input, pct, secondary, Unavailable, VslHeader } from "../../_ui";
import { LineChart } from "./_LineChart";
import { LiveNow } from "./_LiveNow";

export const dynamic = "force-dynamic";
const PURPLE = "#8b5cf6", ORANGE = "#d97706", TEAL = "#0d9488";
const MAX_ROWS = 50;
/** Identificadores de clique: um valor por visita, não agrupam nada. */
const CLICK_IDS = new Set(["fbclid", "gclid", "gbraid", "wbraid", "ttclid", "msclkid", "srsltid", "igsh", "_gl"]);
const DEVICES: Record<string, string> = { mobile: "Celular", desktop: "Computador", tablet: "Tablet" };

/** "Brazil" → "Brasil". A API usa o nome em inglês, como o VTurb. */
function countryLabels(): Map<string, string> {
  const en = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const pt = new Intl.DisplayNames(["pt-BR"], { type: "region", fallback: "none" });
  const out = new Map<string, string>();
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b), name = en.of(code);
    if (name) out.set(name, pt.of(code) ?? name);
  }
  return out;
}

async function load(player: { id: string; duration: number; pitch_time: number; created_at: string },
  period: { start: Date; end: Date }, wanted: string | undefined) {
  const deps = vslDeps();
  const base = { player: player.id, start: period.start, end: period.end, duration: player.duration, pitch: player.pitch_time };
  const field = (key: string) => queryStats(deps, { ...base, keys: [key], group: "field" });
  const origins = (async () => {
    const found = (await deps.rpc("vsl_param_keys", {
      p_player: player.id, p_start: period.start.toISOString(), p_end: period.end.toISOString(),
    })) as Record<string, number>[];
    const keys = found.map((o) => Object.keys(o)[0]).filter((k) => !CLICK_IDS.has(k));
    const key = keys.find((k) => k === wanted) ?? keys.find((k) => k === "utm_source") ?? keys[0];
    return { keys, key, rows: key ? await queryStats(deps, { ...base, keys: [key], group: "params" }) : [] };
  })();
  const [[total], daily, timed, clicks, source, countries, devices, live] = await Promise.all([
    queryStats(deps, base),
    queryStats(deps, { ...base, tz: ADMIN_TIMEZONE, byDay: true }),
    queryTimed(deps, base), queryClicks(deps, player.id, period.start, period.end), origins, field("country"), field("device_type"),
    deps.rpc("vsl_live", { p_player: player.id, p_minutes: 1 }) as Promise<{ live_users: number }[]>,
  ]);
  return {
    total: total as StatsRow | undefined, timed, clicks, source, countries, devices,
    daily: fillDays(daily, period.start, period.end, ADMIN_TIMEZONE, player.created_at),
    live: live.reduce((sum, d) => sum + d.live_users, 0),
  };
}

/** Percentual de sessões que chegaram a cada passo de 5 segundos. */
function retention(timed: { timed: number; total: number }[], duration: number) {
  const stopped = new Map(timed.map((t) => [t.timed, t.total]));
  const all = timed.reduce((sum, t) => sum + t.total, 0);
  let left = all;
  const points: { second: number; percent: number }[] = [];
  for (let second = 0; second <= duration; second += 5) {
    points.push({ second, percent: all ? (left / all) * 100 : 0 });
    left -= stopped.get(second) ?? 0;
  }
  return points;
}

/** Cliques somados nos mesmos passos de 5 segundos da curva de retenção. */
function clicksByStep(clicks: { timed: number; total_users: number }[], steps: number) {
  const out = Array<number>(steps).fill(0);
  for (const c of clicks) out[Math.min(steps - 1, Math.floor(c.timed / 5))] += c.total_users;
  return out;
}

function Breakdown({ title, rows, duration, pitch, label, controls }: {
  title: string; rows: StatsRow[]; duration: number; pitch: number; label: (value: string) => string; controls?: ReactNode;
}) {
  return (
    <section className={card}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold text-white">{title}</h2>{controls}</div>
      {!rows.length ? <p className="text-sm text-slate-400">Nenhum dado neste período.</p> : <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-slate-400"><tr><th className="pb-2 font-medium">Valor</th>
            {["Visualizações únicas", "Plays únicos", "Play rate", "Engajamento", "Chegou ao pitch", "Clicaram"].map((h) => <th key={h} className="pb-2 pl-3 text-right font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.slice(0, MAX_ROWS).map((row) => {
            const r = rates(row, duration);
            return <tr key={row.value} className="border-t border-slate-800 text-slate-300">
              <td className="max-w-64 break-words py-2.5 text-white">{label(row.value)}</td>
              {[count(row.viewed_device), count(row.started_device), row.viewed_device ? pct(r.play) : "–",
                row.watched_sessions ? pct(r.engagement) : "–", pitch && row.watched_sessions ? pct(r.overPitch) : "–", count(row.clicked_device),
              ].map((v, i) => <td key={i} className="pl-3 text-right tabular-nums">{v}</td>)}</tr>;
          })}</tbody></table>
        {rows.length > MAX_ROWS && <p className="mt-3 text-xs text-slate-400">Mostrando os {MAX_ROWS} com mais visualizações, de {count(rows.length)}. A lista completa está na API.</p>}
      </div>}
    </section>
  );
}

type Query = { dias?: string | string[]; de?: string | string[]; ate?: string | string[]; origem?: string | string[] };

export default async function VslAnalyticsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f]{24}$/.test(id)) notFound();
  const { data: player, error } = await supabaseAdmin().from("vsl_players")
    .select("id,name,status,duration,pitch_time,created_at").eq("id", id).is("archived_at", null).maybeSingle();
  if (!error && !player) notFound();
  const period = readPeriod(query);
  const data = player && await load(player, period, typeof query.origem === "string" ? query.origem : undefined)
    .catch((e) => { console.error("[vsl] analytics do painel", e); return null; });
  if (!player || !data) return <div className="mx-auto max-w-6xl p-5 md:p-8"><Unavailable /></div>;

  const { total, duration, pitch } = { total: data.total, duration: player.duration, pitch: player.pitch_time };
  const r = total && rates(total, duration);
  const curve = retention(data.timed, duration);
  const range = period.preset ? { dias: String(period.preset) } : { de: period.from, ate: period.to };
  const countries = countryLabels();
  const day = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
  const tiles: [string, string, string][] = [
    ["Visualizações únicas", count(total?.viewed_device ?? 0), `${count(total?.viewed ?? 0)} no total`],
    ["Plays únicos", count(total?.started_device ?? 0), `${count(total?.started ?? 0)} no total`],
    ["Play rate", total?.viewed_device ? pct(r!.play) : "–", "de quem viu, deu play"],
    ["Engajamento", total?.watched_sessions ? pct(r!.engagement) : "–", "do vídeo assistido, em média"],
    ["Retenção no pitch", pitch && total?.watched_sessions ? pct(r!.overPitch) : "–", pitch ? `chegou a ${formatClock(pitch)}` : "defina o pitch em Configurar"],
    ["Assistiram até o fim", count(total?.finished_session ?? 0), "sessões"],
    ["Clicaram para comprar", count(total?.clicked_device ?? 0), `${count(total?.clicked ?? 0)} cliques no total`],
    ["Taxa de clique", total?.started_device ? pct(percent(total.clicked_device, total.started_device)) : "–", "dos plays únicos"],
  ];

  return (
    <div className="mx-auto max-w-6xl p-5 md:p-8">
      <VslHeader id={id} name={player.name} status={player.status} tab="analytics" />
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((days) => <Link key={days} href={`?dias=${days}`} aria-current={period.preset === days ? "true" : undefined}
            className={`rounded-lg border px-3 py-2 text-sm ${period.preset === days ? "border-[#cbad78] text-white" : "border-slate-800 text-slate-400 hover:text-white"}`}>{days === 1 ? "Hoje" : `${days} dias`}</Link>)}
          <form className="flex flex-wrap items-center gap-2" key={`${period.from}${period.to}`}>
            <input type="date" name="de" aria-label="De" required defaultValue={period.from} className={`${input} !w-auto !py-2`} />
            <input type="date" name="ate" aria-label="Até" required defaultValue={period.to} className={`${input} !w-auto !py-2`} />
            <button className={`${secondary} !py-2`}>Aplicar</button>
          </form>
        </div>
        <LiveNow id={id} initial={data.live} />
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-800 bg-slate-800 md:grid-cols-4">
        {tiles.map(([name, value, note]) => <div key={name} className="bg-[#0b1220] p-4 md:p-5"><dt className="text-sm text-slate-400">{name}</dt>
          <dd className="mt-1 text-2xl font-semibold text-white">{value}<span className="mt-1 block text-xs font-normal text-slate-400">{note}</span></dd></div>)}
      </dl>

      {!total ? <p className="mt-6 rounded-xl border border-dashed border-slate-700 p-6 text-sm text-slate-400">Nenhuma visualização neste período. Confira se o código está na página e se o domínio dela está cadastrado em <Link href={`/admin/vsl/${id}`} className="underline">Configurar</Link>.</p> : (
        <div className="mt-6 space-y-6">
          <section className={card}>{data.timed.length ? <LineChart title="Retenção: quantos continuam em cada momento" axis="Momento" unit="%" max={100} area
            labels={curve.map((p) => formatClock(p.second))} series={[{ name: "continuam assistindo", color: PURPLE, values: curve.map((p) => p.percent) }]}
            marker={pitch ? { index: pitch / 5, label: `Pitch ${formatClock(pitch)}` } : undefined} />
            : <p className="text-sm text-slate-400">A curva de retenção aparece depois do primeiro play.</p>}</section>
          <section className={card}>{total.clicked > 0 ? <LineChart title="Cliques: em que momento do vídeo" axis="Momento" bars
            labels={curve.map((p) => formatClock(p.second))} series={[{ name: "cliques", color: TEAL, values: clicksByStep(data.clicks, curve.length) }]}
            marker={pitch ? { index: pitch / 5, label: `Pitch ${formatClock(pitch)}` } : undefined} />
            : <p className="text-sm text-slate-400">Nenhum clique de compra neste período. Contam os botões da VSL e os links da página para pay.hotmart.com.</p>}</section>
          <section className={card}><LineChart title="Visualizações e plays por dia" axis="Dia" labels={data.daily.map((d) => day(d.day!))}
            series={[{ name: "Visualizações únicas", color: PURPLE, values: data.daily.map((d) => d.viewed_device) }, { name: "Plays únicos", color: ORANGE, values: data.daily.map((d) => d.started_device) }]} /></section>
          <Breakdown title="Origem do tráfego" rows={data.source.rows} duration={duration} pitch={pitch} label={(v) => v}
            controls={data.source.keys.length > 0 && <form className="flex items-center gap-2">
              {Object.entries(range).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <select name="origem" aria-label="Parâmetro da URL" defaultValue={data.source.key} key={data.source.key} className={`${input} !w-auto !py-2`}>{data.source.keys.map((k) => <option key={k}>{k}</option>)}</select>
              <button className={`${secondary} !py-2`}>Ver</button></form>} />
          <Breakdown title="Aparelhos" rows={data.devices} duration={duration} pitch={pitch} label={(v) => DEVICES[v] ?? "Não identificado"} />
          <Breakdown title="Países" rows={data.countries} duration={duration} pitch={pitch} label={(v) => countries.get(v) ?? "Não identificado"} />
        </div>
      )}
    </div>
  );
}
