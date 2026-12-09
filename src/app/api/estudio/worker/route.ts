import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { ESTUDIO_BUCKET, ESTUDIO_TABLE, studioEnabled, studioPublicEnabled } from "@/lib/estudio";
import { supabaseAdmin } from "@/lib/supabase/server";

const payload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("claim") }),
  z.object({
    action: z.literal("result"), id: z.uuid(), token: z.uuid(),
    status: z.enum(["finished", "failed", "attention"]), message: z.string().max(300),
  }),
]);

function authorized(request: Request) {
  const configured = process.env.ESTUDIO_WORKER_TOKEN ?? "";
  const expected = Buffer.from("Bearer " + configured);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return configured.length >= 32 && received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request: Request) {
  if (!studioEnabled() || !authorized(request)) return Response.json({ error: "Indisponível." }, { status: 401 });
  const parsed = payload.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Comando inválido." }, { status: 400 });
  const input = parsed.data;
  const supabase = supabaseAdmin();

  if (input.action === "result") {
    const { data, error } = await supabase.from(ESTUDIO_TABLE).update({
      status: input.status, message: input.message, finished_at: new Date().toISOString(),
    }).eq("id", input.id).eq("run_token", input.token).in("status", ["running", input.status]).select("id").maybeSingle();
    if (error) return Response.json({ error: "Falha ao salvar o resultado." }, { status: 503 });
    return data ? Response.json({ ok: true }) : Response.json({ error: "Execução não encontrada." }, { status: 409 });
  }

  const { data: job, error } = await supabase.rpc("estudio_live_claim", { p_allow_public: studioPublicEnabled() }).maybeSingle<{
    id: string; run_token: string; title: string; audience: "practice" | "public";
    video_path: string; link: string | null; link_title: string | null; comment: string | null;
  }>();
  if (error) return Response.json({ error: "Não foi possível consultar a fila." }, { status: 503 });
  if (!job) return Response.json({ job: null });
  const download = await supabase.storage.from(ESTUDIO_BUCKET).createSignedUrl(job.video_path, 900);
  if (download.error || !download.data) {
    await supabase.from(ESTUDIO_TABLE).update({
      status: "failed", message: "Vídeo indisponível no armazenamento.", finished_at: new Date().toISOString(),
    }).eq("id", job.id).eq("run_token", job.run_token).eq("status", "running");
    return Response.json({ job: null });
  }
  return Response.json({
    job: { id: job.id, token: job.run_token, title: job.title, audience: job.audience, link: job.link,
      linkTitle: job.link_title, comment: job.comment, videoUrl: download.data.signedUrl },
  }, { headers: { "Cache-Control": "no-store" } });
}
