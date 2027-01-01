"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { DangerActionState } from "@/app/admin/actions";
import { isAdminSession } from "@/lib/admin-auth";
import { supabaseAdmin } from "@/lib/supabase/server";
import { bunnyPlaylist, createBunnyVideo, getBunnyVideo, missingBunnyEnv, signBunnyUpload, type BunnyUpload } from "@/lib/vsl/bunny";
import { normalizeDomain } from "@/lib/vsl/collect";
import { buttonSchema, MAX_BUTTONS, parseClock, revealSchema, settingsSchema, type VslButton, type VslReveal } from "@/lib/vsl/settings";

export type VslActionState = { error?: string; success?: string };
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const EXPIRED = "Sessão expirada. Entre novamente no painel.";
const DATABASE = "Não foi possível salvar. Verifique a conexão e se a migração da VSL foi aplicada.";
const LOCKED = "Esta VSL já tem audiência. Trocar o vídeo misturaria durações no mesmo histórico; crie uma nova VSL.";
const validId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{24}$/.test(id);

async function hasAudience(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin().from("vsl_sessions").select("session_id").eq("player_id", id).limit(1);
  if (error) throw new Error("vsl_sessions");
  return data.length > 0;
}

/** Momento digitado: "pitch" ou minutos:segundos. */
function readMoment(raw: unknown, pitch: number, duration: number): number | "pitch" | { error: string } {
  if (raw === "pitch") return pitch > 0 ? "pitch" : { error: "defina o momento do pitch ou escolha outro momento." };
  const at = typeof raw === "string" && raw.trim() ? parseClock(raw) : null;
  if (at === null) return { error: "escreva o momento como minutos:segundos, por exemplo 12:30." };
  return duration > 0 && at >= duration ? { error: "o momento precisa vir antes do fim do vídeo." } : at;
}

/** Lê os botões e o conteúdo oculto enviados pelo formulário como JSON. */
function readOffer(raw: string, pitch: number, duration: number): { buttons: VslButton[]; reveal: VslReveal | null } | { error: string } {
  let input: { buttons?: Record<string, unknown>[]; reveal?: Record<string, unknown> | null };
  try { input = JSON.parse(raw); } catch { return { error: "Não foi possível ler os botões. Recarregue a página." }; }
  const list = Array.isArray(input?.buttons) ? input.buttons : [];
  if (list.length > MAX_BUTTONS) return { error: `Cadastre até ${MAX_BUTTONS} botões.` };
  const buttons: VslButton[] = [];
  for (const [i, item] of list.entries()) {
    const name = `Botão ${i + 1}: `;
    if (!String(item?.text ?? "").trim()) return { error: `${name}escreva o texto.` };
    const at = readMoment(item.at, pitch, duration);
    if (typeof at === "object") return { error: name + at.error };
    const parsed = buttonSchema.safeParse({ ...item, url: String(item.url ?? "").trim(), at });
    if (!parsed.success) return { error: name + (parsed.error.issues[0].path[0] === "url" ? "cole um link completo, começando com https://." : "revise texto e cores.") };
    buttons.push(parsed.data);
  }
  if (!input.reveal || !String(input.reveal.selector ?? "").trim()) return { buttons, reveal: null };
  const at = readMoment(input.reveal.at, pitch, duration);
  if (typeof at === "object") return { error: `Conteúdo oculto: ${at.error}` };
  const reveal = revealSchema.safeParse({ ...input.reveal, at });
  return reveal.success ? { buttons, reveal: reveal.data } : { error: "Conteúdo oculto: use um seletor de até 200 caracteres." };
}

export async function createVsl(_: VslActionState, form: FormData): Promise<VslActionState> {
  if (!(await isAdminSession())) return { error: EXPIRED };
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 128) return { error: "Dê um nome de até 128 caracteres." };
  const { data, error } = await supabaseAdmin().from("vsl_players")
    .insert({ name, settings: settingsSchema.parse({}) }).select("id").single();
  if (error) return { error: DATABASE };
  revalidatePath("/admin/vsl");
  redirect(`/admin/vsl/${data.id}`);
}

export async function saveVsl(_: VslActionState, form: FormData): Promise<VslActionState> {
  if (!(await isAdminSession())) return { error: EXPIRED };
  const id = form.get("id");
  if (!validId(id)) return { error: "VSL inválida." };
  const text = (key: string) => String(form.get(key) ?? "");
  const on = (key: string) => form.get(key) === "on";

  const name = text("name").trim();
  if (!name || name.length > 128) return { error: "Dê um nome de até 128 caracteres." };
  const pitch = parseClock(text("pitch"));
  if (pitch === null) return { error: "Escreva o momento do pitch como minutos:segundos, por exemplo 12:30." };

  const lines = text("domains").split(/[\s,;]+/).filter(Boolean);
  const domains: string[] = [];
  for (const line of lines) {
    const domain = normalizeDomain(line);
    if (!domain) return { error: `"${line}" não é um domínio válido. Use algo como site.com.br ou *.site.com.br.` };
    if (!domains.includes(domain)) domains.push(domain);
  }
  if (domains.length > 50) return { error: "Cadastre até 50 domínios." };

  const db = supabaseAdmin();
  const { data: player, error } = await db.from("vsl_players").select("duration").eq("id", id).is("archived_at", null).maybeSingle();
  if (error) return { error: DATABASE };
  if (!player) return { error: "Esta VSL não existe mais." };
  if (player.duration > 0 && pitch >= player.duration) return { error: "O pitch precisa acontecer antes do fim do vídeo." };
  const offer = readOffer(text("offer"), pitch, player.duration);
  if ("error" in offer) return offer;

  const settings = settingsSchema.safeParse({
    ...offer,
    color: text("color"), autoplay: on("autoplay"), inviteTitle: text("inviteTitle"),
    inviteSubtitle: text("inviteSubtitle"), invitePosition: text("invitePosition"), resume: on("resume"),
    controls: {
      play: on("c_play"), progress: on("c_progress"), time: on("c_time"),
      volume: on("c_volume"), speed: on("c_speed"), fullscreen: on("c_fullscreen"),
    },
  });
  if (!settings.success) return { error: "Revise a aparência: cor ou texto do convite inválido." };

  const { error: failed } = await db.from("vsl_players")
    .update({ name, pitch_time: pitch, domains, settings: settings.data }).eq("id", id);
  if (failed) return { error: DATABASE };
  revalidatePath("/admin/vsl", "layout");
  return { success: "Alterações salvas. Já valem em todas as páginas." };
}

/** Cria o vídeo no Bunny (ou retoma o envio pendente) e autoriza o navegador a enviar. */
export async function startUpload(id: string): Promise<Result<{ upload: BunnyUpload }>> {
  if (!(await isAdminSession())) return { ok: false, error: EXPIRED };
  if (!validId(id)) return { ok: false, error: "VSL inválida." };
  if (missingBunnyEnv().length) return { ok: false, error: "O Bunny ainda não está configurado." };
  try {
    if (await hasAudience(id)) return { ok: false, error: LOCKED };
    const db = supabaseAdmin();
    const { data: player } = await db.from("vsl_players").select("name,status,bunny_video_id")
      .eq("id", id).is("archived_at", null).maybeSingle();
    if (!player) return { ok: false, error: "Esta VSL não existe mais." };
    const videoId = player.status === "uploading" && player.bunny_video_id
      ? player.bunny_video_id as string : await createBunnyVideo(player.name);
    const { error } = await db.from("vsl_players")
      .update({ status: "uploading", bunny_video_id: videoId, playlist_url: null, duration: 0 }).eq("id", id);
    if (error) return { ok: false, error: DATABASE };
    return { ok: true, upload: signBunnyUpload(videoId) };
  } catch (error) {
    console.error("[vsl] upload", error);
    return { ok: false, error: "O Bunny não aceitou o pedido. Confira a chave e o ID da biblioteca." };
  }
}

/** Confere o processamento e, quando termina, libera o vídeo no player. */
export async function checkVideo(id: string): Promise<Result<{ state: "processing" | "ready" | "failed"; progress: number }>> {
  if (!(await isAdminSession())) return { ok: false, error: EXPIRED };
  if (!validId(id)) return { ok: false, error: "VSL inválida." };
  try {
    const db = supabaseAdmin();
    const { data: player } = await db.from("vsl_players").select("bunny_video_id").eq("id", id).is("archived_at", null).maybeSingle();
    if (!player?.bunny_video_id) return { ok: false, error: "Nenhum vídeo enviado." };
    const video = await getBunnyVideo(player.bunny_video_id);
    const playlist = bunnyPlaylist(player.bunny_video_id);
    if (video.state === "ready" && !playlist) return { ok: false, error: "Falta configurar BUNNY_CDN_HOSTNAME." };
    const { error } = await db.from("vsl_players").update(video.state === "ready"
      ? { status: "ready", playlist_url: playlist, duration: video.duration, aspect_ratio: video.aspect }
      : { status: video.state }).eq("id", id);
    if (error) return { ok: false, error: DATABASE };
    return { ok: true, state: video.state, progress: video.progress };
  } catch (error) {
    console.error("[vsl] processamento", error);
    return { ok: false, error: "Não foi possível consultar o Bunny agora." };
  }
}

/** Alternativa sem upload: uma playlist HLS já hospedada. Duração lida pelo navegador. */
export async function saveHlsLink(id: string, link: string, duration: number, aspect: number): Promise<Result> {
  if (!(await isAdminSession())) return { ok: false, error: EXPIRED };
  let url: URL | null = null;
  try { url = new URL(link); } catch { /* tratado abaixo */ }
  if (!validId(id) || url?.protocol !== "https:" || !/\.m3u8$/i.test(url.pathname)) {
    return { ok: false, error: "Cole um link https que termine em .m3u8." };
  }
  if (!(duration >= 1 && duration <= 86_400) || !(aspect >= 0.2 && aspect <= 5)) {
    return { ok: false, error: "Não foi possível ler a duração deste vídeo." };
  }
  try {
    if (await hasAudience(id)) return { ok: false, error: LOCKED };
  } catch {
    return { ok: false, error: DATABASE };
  }
  const { error } = await supabaseAdmin().from("vsl_players").update({
    status: "ready", bunny_video_id: null, playlist_url: url.href, duration: Math.round(duration), aspect_ratio: aspect,
  }).eq("id", id).is("archived_at", null);
  if (error) return { ok: false, error: DATABASE };
  revalidatePath("/admin/vsl", "layout");
  return { ok: true };
}

export async function archiveVsl(_: DangerActionState, form: FormData): Promise<DangerActionState> {
  if (!(await isAdminSession())) return { error: EXPIRED };
  const id = form.get("id");
  if (!validId(id)) return { error: "VSL inválida." };
  const { error } = await supabaseAdmin().from("vsl_players").update({ archived_at: new Date().toISOString() }).eq("id", id);
  if (error) return { error: DATABASE };
  revalidatePath("/admin/vsl");
  redirect("/admin/vsl");
}

export async function liveNow(id: string): Promise<number | null> {
  if (!(await isAdminSession()) || !validId(id)) return null;
  const { data, error } = await supabaseAdmin().rpc("vsl_live", { p_player: id, p_minutes: 1 });
  return error ? null : (data as { live_users: number }[]).reduce((sum, d) => sum + d.live_users, 0);
}
