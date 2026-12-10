"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin-auth";
import { ESTUDIO_BUCKET, ESTUDIO_TABLE, studioEnabled, studioPublicEnabled, liveExecutors, videoPath } from "@/lib/estudio";
import { supabaseAdmin } from "@/lib/supabase/server";

async function requireStudio() {
  await requireAdmin();
  if (!studioEnabled()) throw new Error("Estúdio indisponível neste ambiente.");
}

export async function prepareVideoUpload(extension: string) {
  await requireStudio();
  if (!["mp4", "mov"].includes(extension)) throw new Error("Selecione um MP4 ou MOV.");
  const path = `videos/${randomUUID()}.${extension}`;
  const { data, error } = await supabaseAdmin().storage.from(ESTUDIO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error("Não foi possível preparar o upload.");
  const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  if (url.hostname.endsWith(".supabase.co")) {
    url.hostname = url.hostname.replace(/\.supabase\.co$/, ".storage.supabase.co");
  }
  const endpoint = new URL("/storage/v1/upload/resumable/sign", url).href;
  return { path, endpoint, token: data.token };
}

const draft = z.object({
  id: z.uuid().optional(), title: z.string().trim().min(1).max(150),
  path: z.string().regex(videoPath), audience: z.enum(["practice", "public"]),
  executor: z.enum(liveExecutors).optional(), at: z.iso.datetime(), link: z.string().trim().max(550),
  linkTitle: z.string().trim().max(30), comment: z.string().trim().max(2200),
});

export async function saveLive(input: unknown) {
  await requireStudio();
  const parsed = draft.safeParse(input);
  if (!parsed.success) throw new Error("Confira os campos do agendamento.");
  const item = parsed.data;
  if (item.audience === "public" && !studioPublicEnabled()) throw new Error("Este ambiente aceita apenas lives em Prática.");
  if (Date.parse(item.at) <= Date.now()) throw new Error("Escolha um horário futuro.");
  if (item.link) {
    const link = URL.parse(item.link);
    if (!link || !["http:", "https:"].includes(link.protocol) || link.username || link.password) {
      throw new Error("Use um link HTTP ou HTTPS.");
    }
  }
  if (item.linkTitle && !item.link) throw new Error("Preencha o link antes do título do botão.");

  const supabase = supabaseAdmin();
  const { error: fileError } = await supabase.storage.from(ESTUDIO_BUCKET).info(item.path);
  if (fileError) throw new Error("O vídeo ainda não está disponível no armazenamento.");
  const fields = {
    title: item.title, video_path: item.path, audience: item.audience, ...(item.executor ? { executor: item.executor } : {}), scheduled_at: item.at,
    link: item.link || null, link_title: item.linkTitle || null, comment: item.comment || null,
  };
  const result = item.id
    ? await supabase.from(ESTUDIO_TABLE).update(fields).eq("id", item.id).eq("status", "scheduled").select("id").maybeSingle()
    : await supabase.from(ESTUDIO_TABLE).insert(fields).select("id").single();
  if (result.error || !result.data) throw new Error("Não foi possível salvar. Confira se o agendamento ainda está pendente.");
  revalidatePath("/admin/estudio");
}

export async function changeLive(id: string, command: "cancel" | "transmit", confirmed: boolean) {
  await requireStudio();
  if (!z.uuid().safeParse(id).success || !["cancel", "transmit"].includes(command)) throw new Error("Ação inválida.");
  const supabase = supabaseAdmin();
  const { data: job } = await supabase.from(ESTUDIO_TABLE).select("audience").eq("id", id).eq("status", "scheduled").maybeSingle();
  if (!job) throw new Error("O agendamento já mudou de status.");
  if (command === "transmit" && job.audience === "public" && (!studioPublicEnabled() || !confirmed)) {
    throw new Error("Confirme a transmissão pública.");
  }
  const fields = command === "cancel" ? { status: "cancelled" } : { scheduled_at: new Date().toISOString() };
  const { data, error } = await supabase.from(ESTUDIO_TABLE).update(fields).eq("id", id)
    .eq("status", "scheduled").eq("audience", job.audience).select("id").maybeSingle();
  if (error || !data) throw new Error("O agendamento já mudou de status.");
  revalidatePath("/admin/estudio");
}

export async function releaseLive(id: string, confirmed: boolean) {
  await requireStudio();
  if (!z.uuid().safeParse(id).success || confirmed !== true) throw new Error("Confirme que a live foi encerrada no Instagram.");
  const { data, error } = await supabaseAdmin().from(ESTUDIO_TABLE)
    .update({ status: "failed", message: "Encerramento conferido no Instagram.", finished_at: new Date().toISOString() })
    .eq("id", id).eq("status", "attention").select("id").maybeSingle();
  if (error || !data) throw new Error("A live já mudou de status.");
  revalidatePath("/admin/estudio");
}
