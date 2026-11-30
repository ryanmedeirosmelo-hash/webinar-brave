import { createHash } from "node:crypto";

/**
 * Identificador do evento de Lead de uma inscrição. O mesmo valor vai no
 * evento do navegador (Pixel/TikTok/GTM) e, quando houver, no envio pelo
 * servidor (Conversions API) — é ele que permite à plataforma de anúncios
 * contar a conversão uma vez só.
 *
 * Deriva do token da inscrição por hash: estável, mas sem expor o token, que
 * é a credencial do link da sala.
 */
export function leadEventId(accessToken: string): string {
  return `lead_${createHash("sha256").update(accessToken).digest("hex").slice(0, 32)}`;
}
