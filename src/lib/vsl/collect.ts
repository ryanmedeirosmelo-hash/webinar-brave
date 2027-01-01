// Validação do que o player envia. Tudo aqui vem do navegador do visitante: nada é confiável.
import { z } from "zod";

export const MAX_BODY_BYTES = 32 * 1024;
const MAX_AGE_MS = 5 * 60_000;
const MAX_PARAMS = 30;

const batch = z.object({
  player: z.string().regex(/^[0-9a-f]{24}$/),
  session: z.uuid(),
  device: z.uuid(),
  params: z.record(z.string(), z.string()).default({}),
  events: z.array(z.object({
    id: z.uuid(),
    type: z.enum(["viewed", "started", "paused", "finished", "clicked", "progress"]),
    position: z.number().min(0).max(86_400).transform(Math.floor),
    /** Há quantos ms o evento ocorreu; o relógio do visitante não é usado. */
    age: z.number().min(0),
  })).min(1).max(50),
});

// Nomes exatos: "ad_name" e "campaign_name" são dados de campanha e ficam.
const PERSONAL = new Set([
  "email", "e-mail", "e_mail", "mail", "em", "phone", "phone_number", "phonenumber", "ph", "tel", "telefone",
  "celular", "whatsapp", "name", "nome", "full_name", "fullname", "nome_completo", "first_name", "firstname",
  "last_name", "lastname", "sobrenome", "fn", "ln", "cpf", "cnpj", "documento",
]);

export function cleanParams(input: Record<string, string>): Record<string, string> {
  const out: [string, string][] = [];
  for (const [rawKey, rawValue] of Object.entries(input)) {
    const key = rawKey.trim();
    // O Postgres não aceita o caractere nulo dentro de jsonb.
    const value = rawValue.replaceAll("\0", "").trim().slice(0, 200);
    if (!key || key.length > 64 || key.includes("\0") || !value) continue;
    if (PERSONAL.has(key.toLowerCase()) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(value)) continue;
    out.push([key, value]);
    if (out.length === MAX_PARAMS) break;
  }
  return Object.fromEntries(out);
}

export function parseBatch(raw: string, now = Date.now()) {
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const result = batch.safeParse(json);
  if (!result.success) return null;
  const { params, events, ...ids } = result.data;
  return {
    ...ids,
    params: cleanParams(params),
    events: events.map(({ age, ...event }) => ({
      ...event, at: new Date(now - Math.min(age, MAX_AGE_MS)).toISOString(),
    })),
  };
}

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Hostname de uma origem http(s), sem "www."; null quando não há. */
export function originHost(origin: string | null): string | null {
  if (!origin) return null;
  try {
    const url = new URL(origin);
    return /^https?:$/.test(url.protocol) ? bare(url.hostname) : null;
  } catch {
    return null;
  }
}

export function domainAllowed(host: string, domains: string[]): boolean {
  return domains.some((d) => (d.startsWith("*.") ? host.endsWith(d.slice(1)) : host === bare(d)));
}

/** "https://www.site.com/pagina" → "site.com"; "*.site.com" é mantido. Inválido → null. */
export function normalizeDomain(raw: string): string | null {
  const value = raw.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:]/)[0];
  const wildcard = value.startsWith("*.");
  const host = bare(wildcard ? value.slice(2) : value);
  if (host === "localhost" && !wildcard) return host;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(host)) return null;
  return wildcard ? `*.${host}` : host;
}

const BOTS = /bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|meta-external|whatsapp\/|preview|headless|lighthouse|pingdom|uptime|curl|wget|python-|axios|node-fetch|go-http|java\/|scrapy/i;
export const isBot = (userAgent: string | null) => !userAgent || BOTS.test(userAgent);

const DEVICES: Record<string, string> = { Celular: "mobile", Computador: "desktop", Tablet: "tablet" };
export const deviceType = (device: string | null) => (device ? DEVICES[device] ?? null : null);

/** O VTurb identifica países pelo nome em inglês ("Brazil"). */
export function countryName(code: string | null): string | null {
  if (!code || !/^[A-Z]{2}$/.test(code)) return null;
  const name = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }).of(code);
  return name ?? null;
}
