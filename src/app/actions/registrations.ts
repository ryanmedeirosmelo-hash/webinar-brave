"use server";

import { attributeAB } from "@/lib/ab-attribution";
import { isChristmasSessions, isPortugueseChristmasWebinar, nextDailySessions, PORTUGUESE_CHRISTMAS_TIMES } from "@/lib/christmas-sessions";
import { headers } from "next/headers";
import { leadEventId } from "@/lib/lead-event";
import { randomUUID } from "crypto";
import { buildLeadWebhookDelivery, type LeadSource } from "@/lib/lead-webhook";
import { supabaseAdmin } from "@/lib/supabase/server";
import { registrationSchema } from "@/lib/schemas";
import {
  buildScheduledStartAt,
  isoWeekday,
  jitSlots,
  recurrenceSlots,
  REGISTRATION_LEAD_MS,
} from "@/lib/time";
import type { FormField } from "@/types/db";

/**
 * Resultado do cadastro do formulário de captura. Em vez de redirecionar no
 * servidor, devolvemos o destino: o navegador dispara o evento de Lead AINDA na
 * página de captura e só então abre a sala, numa navegação completa. Assim os
 * pixels nunca rodam numa URL que carrega o token pessoal do inscrito.
 */
export type RegistrationState =
  | { error?: string; redirectTo?: string; leadEventId?: string }
  | undefined;

const SPANISH_ERRORS: Record<string, string> = {
  "Informe seu nome.": "Escribe tu nombre.",
  "E-mail inválido.": "Correo electrónico no válido.",
  "Data inválida.": "Fecha no válida.",
  "Horário inválido.": "Horario no válido.",
  "Dados inválidos.": "Datos no válidos.",
  "Webinar indisponível.": "Webinario no disponible.",
  "Informe seu WhatsApp válido com DDD.": "Introduce un WhatsApp válido con código de área.",
  "Não foi possível concluir a inscrição. Tente de novo.":
    "No se pudo completar la inscripción. Inténtalo de nuevo.",
  "Escolha um dia em que a aula acontece.": "Elige un día en el que haya clase.",
  "Escolha um horário válido da aula.": "Elige un horario válido de la clase.",
  "Este horário já passou. Escolha o próximo.": "Este horario ya pasó. Elige el siguiente.",
  "Esta sessão já foi encerrada. Escolha a próxima.": "Esta sesión ya terminó. Elige la siguiente.",
  "As inscrições para esta aula ainda não abriram.":
    "Las inscripciones para esta clase todavía no están abiertas.",
  "Escolha o próximo horário disponível ou a sessão das 20h.":
    "Elige el próximo horario disponible o la sesión de las 20:00.",
  "Esta sessão já foi encerrada. Escolha o próximo horário.":
    "Esta sesión ya terminó. Elige el próximo horario.",
  "Este horário já passou.": "Este horario ya pasó.",
  "Escolha um horário no futuro.": "Elige un horario futuro.",
};

function localizedRegistrationError(message: string, formData: FormData): string {
  const language = String(formData.get("language") ?? "");
  return /^es(?:-|$)/i.test(language) ? SPANISH_ERRORS[message] ?? message : message;
}

type WebinarRow = {
  id: string;
  slug: string;
  timezone: string;
  status: string;
  type: string;
  jit_interval_minutes: number;
  duration_seconds: number;
  recurrence_enabled: boolean;
  recurrence_freq: string;
  recurrence_days: number[] | null;
  available_times: string[] | null;
  form_fields: FormField[] | null;
  integrations: Record<string, unknown> | null;
};

type StoredRegistration = { access_token: string; created_at: string };

const WEBINAR_COLS =
  "id, slug, timezone, status, type, jit_interval_minutes, duration_seconds, recurrence_enabled, recurrence_freq, recurrence_days, available_times, form_fields, integrations";

function sourceText(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 2_000) : "";
}

function forwardedValue(value: string | null) {
  return value?.split(",")[0]?.trim() ?? "";
}

async function sessionUrl(accessToken: string, path = `/watch/${accessToken}`) {
  const requestHeaders = await headers();
  const host =
    forwardedValue(requestHeaders.get("x-forwarded-host")) ||
    forwardedValue(requestHeaders.get("host"));
  const requestedProtocol = forwardedValue(requestHeaders.get("x-forwarded-proto"));
  const protocol = requestedProtocol === "http" ? "http" : "https";

  try {
    return new URL(path, `${protocol}://${host}`).toString();
  } catch {
    // Só ocorre em ambientes sem host HTTP válido. A inscrição permanece
    // íntegra e o webhook recebe um valor vazio em vez de um link incorreto.
    return "";
  }
}

async function leadSource(input: LeadSource): Promise<LeadSource> {
  const requestHeaders = await headers();
  return {
    origin:
      sourceText(input.origin) ||
      requestHeaders.get("referer") ||
      requestHeaders.get("origin") ||
      "",
    referrer: sourceText(input.referrer),
    userAgent: sourceText(input.userAgent) || requestHeaders.get("user-agent") || "",
  };
}

function whatsappIsRequired(w: WebinarRow) {
  return w.form_fields?.some(
    (field) => field.key === "whatsapp" && field.enabled && field.required
  );
}

function isWeekly(w: WebinarRow): boolean {
  return (
    w.type !== "just_in_time" &&
    w.recurrence_enabled &&
    w.recurrence_freq === "weekly" &&
    (w.recurrence_days?.length ?? 0) > 0
  );
}

/**
 * Insere a inscrição e a entrega de webhook como uma única operação do banco.
 * O token é criado antes para que o payload já carregue o link final da sala.
 */
async function storeRegistration(
  webinar: WebinarRow,
  registration: {
    name: string;
    email: string;
    phone: string | null;
    scheduledStartAt: Date;
  },
  source: LeadSource | null
) {
  const accessToken = randomUUID();
  const createdAt = new Date().toISOString();
  const registeredSessionUrl = await sessionUrl(accessToken);
  const registeredCalendarUrl = await sessionUrl(accessToken, `/agenda/${accessToken}`);
  const delivery = source && buildLeadWebhookDelivery(
    webinar,
    {
      name: registration.name,
      email: registration.email,
      phone: registration.phone,
      scheduledStartAt: registration.scheduledStartAt.toISOString(),
      createdAt,
      sessionUrl: registeredSessionUrl,
      calendarUrl: registeredCalendarUrl,
    },
    source
  );

  return supabaseAdmin()
    .rpc("create_registration_with_webhook_delivery", {
      p_webinar_id: webinar.id,
      p_name: registration.name,
      p_email: registration.email,
      p_phone: registration.phone,
      p_scheduled_start_at: registration.scheduledStartAt.toISOString(),
      p_timezone: webinar.timezone,
      p_access_token: accessToken,
      p_created_at: createdAt,
      p_webhook_url: delivery?.targetUrl ?? null,
      p_webhook_payload: delivery?.payload ?? null,
    })
    .single<StoredRegistration>();
}

/**
 * Valida se a sessão (date+time) é elegível pra inscrição neste webinar.
 * `enforceLeadWindow` liga a regra "cadastro só abre 8h antes" (fluxo recorrente).
 * Retorna a mensagem de erro, ou null se estiver tudo certo.
 */
function validateSession(
  w: WebinarRow,
  date: string,
  time: string,
  scheduledStartAt: Date,
  enforceLeadWindow: boolean,
  requireFutureSession = false
): string | null {
  const now = Date.now();
  const startMs = scheduledStartAt.getTime();
  const elapsed = (now - startMs) / 1000;

  // Recorrência semanal tem prioridade sobre o tipo: garante a janela de 8h
  // mesmo que o webinar também esteja marcado como just_in_time.
  if (isWeekly(w)) {
    if (!(w.recurrence_days ?? []).includes(isoWeekday(date))) {
      return "Escolha um dia em que a aula acontece.";
    }
    if (!(w.available_times ?? []).includes(time)) {
      return "Escolha um horário válido da aula.";
    }
    if (requireFutureSession && elapsed >= 0) {
      return "Este horário já passou. Escolha o próximo.";
    }
    if (elapsed >= w.duration_seconds) {
      return "Esta sessão já foi encerrada. Escolha a próxima.";
    }
    // "Cadastro abre 8h antes": antes da janela não deixa inscrever.
    if (enforceLeadWindow && now < startMs - REGISTRATION_LEAD_MS) {
      return "As inscrições para esta aula ainda não abriram.";
    }
    return null;
  }

  if (w.type === "just_in_time") {
    // Além da próxima janela, aceita a sessão que acabou de começar enquanto
    // ela ainda está ao vivo. Assim um clique na virada do minuto não falha e
    // o lead é levado direto à transmissão em vez de precisar se cadastrar de
    // novo para o minuto seguinte.
    const jitCandidates = jitSlots({
      intervalMinutes: Math.max(1, Math.floor(w.jit_interval_minutes || 15)),
      durationSeconds: w.duration_seconds,
      timezone: w.timezone,
      nowMs: now,
      upcoming: 1,
    });
    const fixedCandidates = recurrenceSlots({
      times: w.available_times ?? [],
      days: [1, 2, 3, 4, 5, 6, 7],
      durationSeconds: w.duration_seconds,
      timezone: w.timezone,
      nowMs: now,
      upcoming: 1,
    });
    const isAllowedSession = [...jitCandidates, ...fixedCandidates].some((slot) => slot.startMs === startMs);
    if (!isAllowedSession) {
      return "Escolha o próximo horário disponível ou a sessão das 20h.";
    }
    if (elapsed >= w.duration_seconds) {
      return "Esta sessão já foi encerrada. Escolha o próximo horário.";
    }
    return null;
  }

  // Webinar único: só horário no futuro (margem de 60s pra fuso/relógio).
  if (requireFutureSession && elapsed >= 0) return "Este horário já passou.";
  if (elapsed > 60) return "Escolha um horário no futuro.";
  return null;
}

/**
 * Cria a inscrição (form de marketing clássico): valida, insere e redireciona
 * pra /watch/<access_token>.
 */
export async function createRegistration(
  _prev: RegistrationState,
  formData: FormData
): Promise<RegistrationState> {
  const id = registrationSchema.pick({ webinarId: true }).safeParse({ webinarId: formData.get("webinarId") });
  if (!id.success) return { error: localizedRegistrationError("Webinar indisponível.", formData) };

  const supabase = supabaseAdmin();

  const { data: webinar, error: wErr } = await supabase
    .from("webinars")
    .select(WEBINAR_COLS)
    .eq("id", id.data.webinarId)
    .single<WebinarRow>();

  if (wErr || !webinar || webinar.status !== "active") {
    return { error: localizedRegistrationError("Webinar indisponível.", formData) };
  }

  const isChristmas = isChristmasSessions(webinar.slug, webinar.id);
  const guestAccess = isChristmas && !formData.has("email");
  // O banco exige nome e e-mail; o acesso direto usa um endereço interno não entregável.
  const parsed = registrationSchema.omit({ date: true, time: true }).safeParse({
    webinarId: webinar.id,
    name: guestAccess ? "Visitante" : formData.get("name"),
    email: guestAccess ? `navidad-${randomUUID()}@guest.invalid` : formData.get("email"),
    phone: formData.get("phone") ?? undefined,
  });
  if (!parsed.success) {
    return { error: localizedRegistrationError(parsed.error.issues[0]?.message ?? "Dados inválidos.", formData) };
  }

  const { name, email, phone } = parsed.data;
  if ((!guestAccess && whatsappIsRequired(webinar) || guestAccess && formData.get("scheduledSession") !== "immediate") && (phone ?? "").replace(/\D/g, "").length < 8) {
    return {
      error: localizedRegistrationError("Informe seu WhatsApp válido com DDD.", formData),
    };
  }

  let scheduledStartAt: Date;
  if (isChristmas) {
    const selected = formData.get("scheduledSession");
    const now = Date.now();
    if (selected === "immediate") {
      scheduledStartAt = new Date(now + 27_000);
    } else {
      const slot = nextDailySessions(isPortugueseChristmasWebinar(webinar.id) ? PORTUGUESE_CHRISTMAS_TIMES : webinar.available_times ?? [], webinar.timezone, now)
        .find(({ startMs }) => String(startMs) === selected);
      if (!slot) return { error: localizedRegistrationError("Este horário já passou. Escolha o próximo.", formData) };
      scheduledStartAt = new Date(slot.startMs);
    }
  } else {
    const session = registrationSchema.pick({ date: true, time: true }).safeParse({
      date: formData.get("date"),
      time: formData.get("time"),
    });
    if (!session.success) {
      return { error: localizedRegistrationError(session.error.issues[0]?.message ?? "Dados inválidos.", formData) };
    }
    const { date, time } = session.data;
    scheduledStartAt = buildScheduledStartAt(date, time, webinar.timezone);
    const err = validateSession(webinar, date, time, scheduledStartAt, false, true);
    if (err) return { error: localizedRegistrationError(err, formData) };
  }

  // Idempotência: mesma pessoa + mesma sessão → reaproveita a inscrição, como o
  // fluxo recorrente já faz. No celular o envio duplicado é rotina — a pessoa
  // toca, a rede demora, a tela não muda e ela toca de novo. Sem isso, cada
  // toque virava um lead novo, um token novo e mais um disparo de WhatsApp.
  const { data: existing } = await supabase
    .from("registrations")
    .select("access_token")
    .eq("webinar_id", webinar.id)
    .eq("email", email)
    .eq("scheduled_start_at", scheduledStartAt.toISOString())
    .limit(1)
    .maybeSingle<{ access_token: string }>();

  if (existing?.access_token) {
    await attributeAB(webinar.id, { registrationToken: existing.access_token });
    return { redirectTo: `/watch/${existing.access_token}` };
  }

  const source = guestAccess && formData.get("scheduledSession") === "immediate" ? null : await leadSource({
    origin: formData.get("origin")?.toString(),
    referrer: formData.get("referrer")?.toString(),
    userAgent: formData.get("user_agent")?.toString(),
  });
  const registrationWebinar = guestAccess && isPortugueseChristmasWebinar(webinar.id)
    ? {
        ...webinar,
        integrations: {
          ...webinar.integrations,
          webhook: {
            enabled: true,
            value: "https://n8n-ergx.srv1981182.hstgr.cloud/webhook/disparar-flow-pagina-2",
          },
        },
      }
    : webinar;
  const { data: reg, error: rErr } = await storeRegistration(
    registrationWebinar,
    { name, email, phone: phone || null, scheduledStartAt },
    source
  );

  if (rErr || !reg) {
    return {
      error: localizedRegistrationError("Não foi possível concluir a inscrição. Tente de novo.", formData),
    };
  }

  // Antes da aula, a pessoa segue direto para a sala: ela mostra a contagem
  // regressiva até o horário marcado. A página final só aparece após o término.
  await attributeAB(webinar.id, { registrationToken: reg.access_token });
  // `inscrito=1` faz a sala mostrar a confirmação. Só a inscrição nova leva o
  // id do evento de Lead — quem já estava inscrito não conta de novo.
  return {
    redirectTo: `/watch/${reg.access_token}?inscrito=1`,
    leadEventId: leadEventId(reg.access_token),
  };
}

export type RegisterResult =
  | {
      ok: true;
      token: string;
      scheduledStartAtIso: string;
      /** Inscrição criada agora (não reaproveitada): só ela conta como Lead. */
      isNew: boolean;
      /** Id do evento de Lead, igual no navegador e na Conversions API. */
      leadEventId: string;
    }
  | { ok: false; error: string };

/**
 * Inscrição do fluxo RECORRENTE (aula-seg/aula-qui): exige nome+email+telefone,
 * respeita a janela de 8h, e RETORNA o token (sem redirect) pro navegador
 * guardar em cache e cair direto na sala. Idempotente por (webinar, email,
 * sessão): se a pessoa já está inscrita naquela sessão, devolve o mesmo token —
 * assim o "re-cadastro silencioso" toda semana não duplica leads.
 */
export async function registerForSession(input: {
  webinarId: string;
  name: string;
  email: string;
  phone: string;
  date: string;
  time: string;
  origin?: string;
  referrer?: string;
  userAgent?: string;
}): Promise<RegisterResult> {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  const phone = (parsed.data.phone ?? "").trim();
  if (phone.replace(/\D/g, "").length < 8) {
    return { ok: false, error: "Informe um telefone válido com DDD." };
  }

  const { webinarId, name, email, date, time } = parsed.data;
  const source = await leadSource(input);
  const supabase = supabaseAdmin();

  const { data: webinar, error: wErr } = await supabase
    .from("webinars")
    .select(WEBINAR_COLS)
    .eq("id", webinarId)
    .single<WebinarRow>();

  if (wErr || !webinar || webinar.status !== "active") {
    return { ok: false, error: "Webinar indisponível." };
  }

  const scheduledStartAt = buildScheduledStartAt(date, time, webinar.timezone);
  const iso = scheduledStartAt.toISOString();
  const err = validateSession(webinar, date, time, scheduledStartAt, true);
  if (err) return { ok: false, error: err };

  // Idempotência: mesma pessoa + mesma sessão → reaproveita a inscrição.
  const { data: existing } = await supabase
    .from("registrations")
    .select("access_token")
    .eq("webinar_id", webinar.id)
    .eq("email", email)
    .eq("scheduled_start_at", iso)
    .limit(1)
    .maybeSingle();

  if (existing?.access_token) {
    await attributeAB(webinar.id, { registrationToken: existing.access_token });
    return {
      ok: true,
      token: existing.access_token,
      scheduledStartAtIso: iso,
      isNew: false,
      leadEventId: leadEventId(existing.access_token),
    };
  }

  const { data: reg, error: rErr } = await storeRegistration(
    webinar,
    { name, email, phone, scheduledStartAt },
    source
  );

  if (rErr || !reg) {
    return { ok: false, error: "Não foi possível concluir a inscrição. Tente de novo." };
  }

  await attributeAB(webinar.id, { registrationToken: reg.access_token });
  return {
    ok: true,
    token: reg.access_token,
    scheduledStartAtIso: iso,
    isNew: true,
    leadEventId: leadEventId(reg.access_token),
  };
}
