import "server-only";
import { isChristmasSessions, isPortugueseChristmasWebinar } from "@/lib/christmas-sessions";

import { COUNTRY_DIAL_CODES } from "@/lib/countries";
import { zonedParts } from "@/lib/time";

type WebinarWebhookConfig = {
  id?: string;
  slug?: string;
  type: string;
  timezone: string;
  integrations: Record<string, unknown> | null;
};

type LeadRegistration = {
  name: string;
  email: string;
  phone: string | null;
  scheduledStartAt: string;
  createdAt: string;
  sessionUrl: string;
  /** Arquivo .ics da sessão (abre "adicionar à agenda" no celular). */
  calendarUrl?: string;
};

export type LeadSource = {
  origin?: string;
  referrer?: string;
  userAgent?: string;
};

type WebhookConfig = { enabled?: unknown; value?: unknown };

const MAX_SOURCE_LENGTH = 2_000;

function text(value: unknown, max = MAX_SOURCE_LENGTH) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function configuredWebhookUrl(integrations: Record<string, unknown> | null): string | null {
  const raw = integrations?.webhook;
  if (!raw || typeof raw !== "object") return null;

  const config = raw as WebhookConfig;
  if (config.enabled !== true || typeof config.value !== "string") return null;

  try {
    const url = new URL(config.value);
    // A URL vem do painel administrativo. Ainda assim, só permitimos HTTPS e
    // recusamos redirects para não transformar a integração em um vetor de SSRF.
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function phoneFields(value: string | null) {
  const input = (value ?? "").trim();
  const raw = input.replace(/\D/g, "").replace(/^00/, "");
  if (!raw) {
    return { telefone: "", telefone_full: "", ddi: "55", whatsapp: "" };
  }

  // O formulário envia o DDI com `+`. Sem esse prefixo, tratamos o valor como
  // telefone brasileiro legado para não confundir um DDD iniciado por 1, 20,
  // 30 etc. com um código internacional.
  const hasInternationalPrefix = input.startsWith("+") || input.startsWith("00");
  const ddi = hasInternationalPrefix
    ? COUNTRY_DIAL_CODES.find((code) => raw.startsWith(code)) ?? "55"
    : "55";
  const full = hasInternationalPrefix ? raw : `${ddi}${raw}`;

  return {
    telefone: full.slice(ddi.length),
    telefone_full: full,
    ddi,
    whatsapp: full ? `+${full}` : "",
  };
}

function aulaLabel(startMs: number, timezone: string, spanish: boolean) {
  const { date, time } = zonedParts(startMs, timezone);
  const today = zonedParts(Date.now(), timezone).date;
  const tomorrow = zonedParts(Date.now() + 86_400_000, timezone).date;
  if (spanish) {
    if (date === today) return `Hoy a las ${time}`;
    if (date === tomorrow) return `Mañana a las ${time}`;
    const [year, month, day] = date.split("-");
    return `${day}/${month}/${year} a las ${time}`;
  }

  const hour = time.replace(":", "h");

  if (date === today) return `Hoje às ${hour}`;
  if (date === tomorrow) return `Amanhã às ${hour}`;

  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year} às ${hour}`;
}

function turma(startMs: number, webinar: WebinarWebhookConfig) {
  const time = zonedParts(startMs, webinar.timezone).time.replace(":", "h");
  return webinar.type === "just_in_time" ? `just_in_time_${time}` : `fixa_${time}`;
}

/**
 * Monta o mesmo contrato de lead que o fluxo anterior do n8n/WordPress usa.
 * O POST acontece no servidor depois que a inscrição já foi persistida.
 */
export function buildLeadWebhookPayload(
  webinar: WebinarWebhookConfig,
  registration: LeadRegistration,
  source: LeadSource
) {
  const startMs = new Date(registration.scheduledStartAt).getTime();
  const phone = phoneFields(registration.phone);

  return {
    origem: text(source.origin),
    referrer: text(source.referrer),
    user_agent: text(source.userAgent),
    nome: registration.name,
    email: registration.email,
    ...phone,
    aula: new Date(startMs).toISOString(),
    aula_ts: String(startMs),
    aula_label: aulaLabel(startMs, webinar.timezone, isChristmasSessions(webinar.slug, webinar.id) && !isPortugueseChristmasWebinar(webinar.id)),
    turma: turma(startMs, webinar),
    fuso: webinar.timezone,
    inscrito_em: new Date(registration.createdAt).toISOString(),
    link_sessao: registration.sessionUrl,
    link_agenda: registration.calendarUrl ?? "",
  };
}

/**
 * Prepara a entrega para a outbox persistente. O cron do Supabase a despacha
 * depois da inscrição, portanto uma integração lenta nunca segura a confirmação
 * nem o redirecionamento do lead.
 */
export function buildLeadWebhookDelivery(
  webinar: WebinarWebhookConfig,
  registration: LeadRegistration,
  source: LeadSource
) {
  const url = configuredWebhookUrl(webinar.integrations);
  if (!url) return null;

  return {
    targetUrl: url,
    payload: buildLeadWebhookPayload(webinar, registration, source),
  };
}
