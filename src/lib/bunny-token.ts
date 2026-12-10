import { createHash } from "node:crypto";

/**
 * Assina um link do CDN do Bunny ("Token Authentication" avançado, SHA256).
 *
 * Segue o exemplo oficial em Node.js do artigo de suporte do Bunny "How to sign
 * URLs for BunnyCDN Token Authentication":
 *
 *   hash  = SHA256(chave + caminho_assinado + expires + parâmetros_ordenados)
 *   token = base64 do hash bruto, com `+`→`-`, `/`→`_` e sem `=`
 *
 * Para HLS usamos o token de DIRETÓRIO (`token_path`): ele vai no caminho da
 * URL (`/bcdn_token=...&token_path=...&expires=.../<guid>/playlist.m3u8`), e a
 * playlist, as sub-playlists e os segmentos — que o player resolve como
 * caminhos relativos — herdam a assinatura sem nenhuma mudança no hls.js.
 *
 * IMPORTANTE: valide numa biblioteca de teste do Bunny antes de ligar o token
 * na biblioteca de produção (docs/video-protegido.md). Se o Bunny recusar o
 * formato, toda sala para de tocar assim que o token for ligado.
 */
export function signBunnyUrl(rawUrl: string, securityKey: string, expiresAtSec: number): string {
  const url = new URL(rawUrl);
  const expires = Math.floor(expiresAtSec);
  const path = decodeURIComponent(url.pathname);
  const directory = path.slice(0, path.lastIndexOf("/") + 1);
  // Arquivo solto na raiz da zona: assina só o arquivo, nunca a zona inteira.
  const isDirectory = directory.length > 1;
  const signaturePath = isDirectory ? directory : path;

  const parameters = new URLSearchParams(url.search);
  if (isDirectory) parameters.set("token_path", signaturePath);
  parameters.sort();

  let parameterData = "";
  let parameterDataUrl = "";
  parameters.forEach((value, key) => {
    if (value === "") return;
    if (parameterData.length > 0) parameterData += "&";
    parameterData += `${key}=${value}`;
    parameterDataUrl += `&${key}=${encodeURIComponent(value)}`;
  });

  const token = createHash("sha256")
    .update(securityKey + signaturePath + expires + parameterData)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");

  if (isDirectory) {
    return `${url.protocol}//${url.host}/bcdn_token=${token}${parameterDataUrl}&expires=${expires}${url.pathname}`;
  }
  return `${url.protocol}//${url.host}${url.pathname}?token=${token}${parameterDataUrl}&expires=${expires}`;
}

/** Hostname servido pelo CDN do Bunny (pull zone padrão ou domínio configurado). */
export function isBunnyCdnHost(hostname: string, configuredHosts: readonly string[] = []): boolean {
  const host = hostname.toLowerCase();
  return host.endsWith(".b-cdn.net") || configuredHosts.includes(host);
}
