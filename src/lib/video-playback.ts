import "server-only";

import { isBunnyCdnHost, signBunnyUrl } from "@/lib/bunny-token";
import { configuredBunnyHosts, resolveVideoSource, type VideoFields } from "@/lib/video-source";
import type { VideoHint } from "@/lib/video-access";

/**
 * Chave de "Token Authentication" da zona de CDN da biblioteca do Bunny.
 * Sem ela o link sai sem assinatura (comportamento antigo) — mas continua
 * entregue só durante a sessão, nunca no HTML da página.
 */
function bunnyTokenKey(): string | null {
  return process.env.BUNNY_TOKEN_KEY?.trim() || null;
}

function isHlsUrl(url: string) {
  return /\.m3u8(\?|$)/i.test(url);
}

/** O que a página pode mandar ao navegador sobre o vídeo, sem a URL. */
export function videoHint(w: VideoFields): VideoHint {
  const url = resolveVideoSource(w).url;
  if (!url) return { available: false, hls: false, origin: null };
  let origin: string | null = null;
  try {
    origin = new URL(url).origin;
  } catch {
    // Caminho relativo (vídeo de teste em /public): mesmo domínio da página.
  }
  return { available: true, hls: isHlsUrl(url), origin };
}

/**
 * URL pronta para o player, assinada quando o vídeo está no CDN do Bunny e a
 * chave está configurada. `expiresAtMs` é o fim da janela de acesso.
 */
export function playbackUrl(w: VideoFields, expiresAtMs: number): string | null {
  const url = resolveVideoSource(w).url;
  if (!url) return null;

  const key = bunnyTokenKey();
  if (!key) return url;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (!isBunnyCdnHost(parsed.hostname, configuredBunnyHosts())) return url;
  return signBunnyUrl(url, key, Math.floor(expiresAtMs / 1000));
}

/** Link para o teste do vídeo no painel, válido por `ttlSeconds` a partir de agora. */
export function playbackUrlFromNow(w: VideoFields, ttlSeconds: number): string | null {
  return playbackUrl(w, Date.now() + ttlSeconds * 1000);
}
