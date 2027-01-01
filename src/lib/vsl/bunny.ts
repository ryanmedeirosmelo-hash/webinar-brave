// API do Bunny Stream. Só no servidor: a chave dá acesso total à biblioteca.
import { createHash } from "node:crypto";
import { resolveVideoSource } from "@/lib/video-source";

const API = "https://video.bunnycdn.com";
/** O envio de um vídeo grande em conexão lenta precisa caber aqui. */
const UPLOAD_TTL_S = 24 * 60 * 60;

export type BunnyVideo = { state: "processing" | "ready" | "failed"; progress: number; duration: number; aspect: number };
export type BunnyUpload = { endpoint: string; headers: Record<string, string> };

function config() {
  const library = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
  const key = process.env.BUNNY_STREAM_API_KEY?.trim();
  return library && key ? { library, key } : null;
}

export function bunnyPlaylist(videoId: string): string | null {
  const library = config()?.library;
  if (!library) return null;
  const source = resolveVideoSource({
    id: "", video_url: "", video_path: null, video_provider: "bunny",
    video_external_url: `https://iframe.mediadelivery.net/play/${library}/${videoId}`,
  });
  return source.url || null;
}

/** Variáveis que faltam para enviar vídeos pelo painel. */
export function missingBunnyEnv(): string[] {
  return ["BUNNY_STREAM_LIBRARY_ID", "BUNNY_STREAM_API_KEY", "BUNNY_CDN_HOSTNAME"].filter((n) => !process.env[n]?.trim());
}

async function call(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  const c = config();
  if (!c) throw new Error("Bunny não configurado");
  const response = await fetch(`${API}/library/${c.library}/videos${path}`, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { AccessKey: c.key, Accept: "application/json", "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error(`Bunny respondeu ${response.status}`);
  return response.json();
}

export async function createBunnyVideo(title: string): Promise<string> {
  const { guid } = await call("", { method: "POST", body: JSON.stringify({ title }) });
  if (typeof guid !== "string") throw new Error("Bunny não devolveu o vídeo");
  return guid;
}

/** Autoriza o navegador a enviar este vídeo, e só ele, direto ao Bunny. */
export function signBunnyUpload(videoId: string): BunnyUpload {
  const c = config();
  if (!c) throw new Error("Bunny não configurado");
  const expires = Math.floor(Date.now() / 1000) + UPLOAD_TTL_S;
  return {
    endpoint: `${API}/tusupload`,
    headers: {
      AuthorizationSignature: createHash("sha256").update(c.library + c.key + expires + videoId).digest("hex"),
      AuthorizationExpire: String(expires), VideoId: videoId, LibraryId: c.library,
    },
  };
}

export async function getBunnyVideo(videoId: string): Promise<BunnyVideo> {
  const v = await call(`/${videoId}`);
  const status = Number(v.status);
  const width = Number(v.width), height = Number(v.height);
  return {
    // 4 = pronto; 5 e 6 = erro de processamento ou de envio; o resto está em andamento.
    state: status === 4 ? "ready" : status === 5 || status === 6 ? "failed" : "processing",
    progress: Number(v.encodeProgress) || 0,
    duration: Math.max(0, Math.round(Number(v.length) || 0)),
    aspect: width > 0 && height > 0 ? Math.min(5, Math.max(0.2, width / height)) : 16 / 9,
  };
}
