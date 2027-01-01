import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/ConfirmAction";
import { publicLeadOrigin } from "@/lib/public-links";
import { supabaseAdmin } from "@/lib/supabase/server";
import { missingBunnyEnv } from "@/lib/vsl/bunny";
import { conversionParam, readSettings } from "@/lib/vsl/settings";
import { archiveVsl } from "../actions";
import { card, Unavailable, VslHeader } from "../_ui";
import { EmbedCode } from "./_EmbedCode";
import { PlayerPreview } from "./_PlayerPreview";
import { SettingsForm } from "./_SettingsForm";
import { VideoPanel } from "./_VideoPanel";

export const dynamic = "force-dynamic";

export default async function VslConfigPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f]{24}$/.test(id)) notFound();
  const db = supabaseAdmin();
  const [{ data: player, error }, { data: sessions }] = await Promise.all([
    db.from("vsl_players").select("*").eq("id", id).is("archived_at", null).maybeSingle(),
    db.from("vsl_sessions").select("session_id").eq("player_id", id).limit(1),
  ]);
  if (error) return <div className="mx-auto max-w-5xl p-5 md:p-8"><Unavailable /></div>;
  if (!player) notFound();
  const settings = readSettings(player.settings);
  const ready = player.status === "ready";
  return (
    <div className="mx-auto max-w-5xl p-5 md:p-8">
      <VslHeader id={id} name={player.name} status={player.status} tab="config" />
      <div className="mt-7 space-y-6">
        <section className={card}>
          <h2 className="mb-4 text-lg font-semibold text-white">Vídeo</h2>
          {ready && <PlayerPreview id={id} version={JSON.stringify([settings, player.playlist_url])} aspect={Number(player.aspect_ratio)} />}
          <VideoPanel id={id} status={player.status} duration={player.duration} locked={!!sessions?.length} missing={missingBunnyEnv()} />
        </section>
        {ready && <section className={card}>
          <h2 className="text-lg font-semibold text-white">Código para a página</h2>
          <EmbedCode id={id} aspect={Number(player.aspect_ratio)} origin={publicLeadOrigin()} domains={player.domains} />
        </section>}
        <section className={card}>
          <h2 className="mb-5 text-lg font-semibold text-white">Configuração</h2>
          <SettingsForm id={id} name={player.name} pitch={player.pitch_time} domains={player.domains} settings={settings} param={conversionParam(process.env.VSL_CONVERSION_PARAM)} />
        </section>
        <div className="flex justify-end">
          <ConfirmAction action={archiveVsl} fields={{ id }} trigger="Arquivar VSL" triggerClassName="rounded-lg px-3 py-2 text-sm text-red-300 hover:bg-red-500/10"
            title="Arquivar esta VSL?" confirmLabel="Arquivar"
            description={<><p>O vídeo para de tocar em todas as páginas onde o código foi colado, e a VSL sai do painel e da API.</p><p>O histórico continua no banco e o arquivo continua no Bunny.</p></>} />
        </div>
      </div>
    </div>
  );
}
