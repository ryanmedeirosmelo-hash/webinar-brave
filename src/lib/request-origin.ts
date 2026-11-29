/**
 * Origem pública (protocolo + domínio) que o visitante abriu. Use com os
 * cabeçalhos de `headers()` (next/headers): em route handlers, `request.url` e
 * `request.headers` trazem o host do próprio servidor, não o domínio real
 * (ex.: aula.seudominio.com) que o lead acessou.
 */
export function originFromHeaders(headers: Headers): string | null {
  const first = (value: string | null) => value?.split(",")[0]?.trim() ?? "";
  const host = first(headers.get("x-forwarded-host")) || first(headers.get("host"));
  if (!host) return null;
  const protocol = first(headers.get("x-forwarded-proto")) === "http" ? "http" : "https";
  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return null;
  }
}

/** URL absoluta de `path` no domínio que o visitante abriu. */
export function absoluteFromHeaders(headers: Headers, path: string, fallbackUrl: string): string {
  return new URL(path, originFromHeaders(headers) ?? fallbackUrl).toString();
}
