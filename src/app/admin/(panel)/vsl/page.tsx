import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase/server";
import { queryStats, rates } from "@/lib/vsl/contract";
import { vslDeps } from "@/lib/vsl/server";
import { formatClock } from "@/lib/vsl/settings";
import { presetRange } from "@/lib/vsl/period";
import { CreateForm } from "./_CreateForm";
import { card, count, pct, Status, Unavailable } from "./_ui";

export const dynamic = "force-dynamic";
type Player = { id: string; name: string; status: string; duration: number; pitch_time: number };

async function load() {
  const { data, error } = await supabaseAdmin().from("vsl_players").select("id,name,status,duration,pitch_time")
    .is("archived_at", null).order("created_at", { ascending: false });
  if (error) return null;
  const deps = vslDeps();
  const period = presetRange(7);
  try {
    return await Promise.all((data as Player[]).map(async (player) => ({
      player,
      row: (await queryStats(deps, {
        player: player.id, ...period, duration: player.duration, pitch: player.pitch_time,
      }))[0] ?? null,
    })));
  } catch {
    return null;
  }
}

export default async function VslPage() {
  const items = await load();
  return (
    <div className="mx-auto max-w-6xl p-5 md:p-8">
      <h1 className="text-2xl font-bold text-white">VSL</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-400">Hospede seus vídeos de venda, cole o player em qualquer página e veja onde a audiência fica ou sai.</p>
      {!items ? <Unavailable /> : <>
        <section className={`mt-7 ${card}`}><CreateForm /></section>
        {!items.length ? <p className="mt-7 rounded-xl border border-dashed border-slate-700 p-6 text-sm text-slate-400">Nenhuma VSL ainda. Crie a primeira acima e envie o vídeo na tela seguinte.</p> : (
          <section className="mt-9">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-white">Suas VSLs</h2><p className="text-xs text-slate-400">Últimos 7 dias, incluindo hoje</p>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-900/70 text-xs text-slate-400"><tr>
                  <th className="px-4 py-3 font-medium">VSL</th><th className="px-3 font-medium">Situação</th>
                  {["Visualizações únicas", "Plays únicos", "Play rate", "Engajamento", "Retenção no pitch"].map((h) => <th key={h} className="px-3 text-right font-medium">{h}</th>)}
                </tr></thead>
                <tbody>{items.map(({ player, row }) => {
                  const r = row && rates(row, player.duration);
                  return <tr key={player.id} className="border-t border-slate-800 text-slate-300">
                    <td className="max-w-72 px-4 py-4"><Link href={`/admin/vsl/${player.id}${player.status === "ready" ? "/analytics" : ""}`} className="break-words font-medium text-white hover:underline">{player.name}</Link>
                      {player.duration > 0 && <span className="mt-1 block text-xs text-slate-400">{formatClock(player.duration)}</span>}</td>
                    <td className="px-3"><Status value={player.status} /></td>
                    {[count(row?.viewed_device ?? 0), count(row?.started_device ?? 0), row?.viewed_device ? pct(r!.play) : "–",
                      row?.watched_sessions ? pct(r!.engagement) : "–",
                      player.pitch_time && row?.watched_sessions ? pct(r!.overPitch) : "–"].map((v, i) => <td key={i} className="px-3 text-right tabular-nums">{v}</td>)}
                  </tr>;
                })}</tbody>
              </table>
            </div>
          </section>
        )}
      </>}
    </div>
  );
}
