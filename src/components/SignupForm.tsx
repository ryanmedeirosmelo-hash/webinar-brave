"use client";

import { useActionState, useMemo, useState, useSyncExternalStore } from "react";
import { unstable_rethrow } from "next/navigation";
import { createRegistration, type RegistrationState } from "@/app/actions/registrations";
import { jitSlots, recurrenceSlots, zonedParts, type JitSlot } from "@/lib/time";
import { ChristmasSessionPicker } from "./ChristmasSessionPicker";
import { COUNTRIES } from "@/lib/countries";
import type { FormField, WebinarType } from "@/types/db";
import { trackLead, type LeadTargets } from "./LeadTracking";

type Props = {
  webinarId: string;
  language: string;
  availableTimes: string[];
  timezone: string;
  type: WebinarType;
  jitIntervalMinutes: number;
  durationSeconds: number;
  recurrenceEnabled: boolean;
  recurrenceFreq: string;
  recurrenceDays: number[];
  /** Campos ligados/rotulados na etapa Login do painel. */
  formFields: FormField[];
  /** País do visitante (ISO, minúsculas) detectado no servidor. */
  detectedCountry?: string | null;
  /** Pixels/GTM ligados neste webinar — recebem o evento de Lead aqui mesmo. */
  leadTargets?: LeadTargets;
  buttonLabel: string;
  buttonColor: string;
  buttonTextColor: string;
  christmasSchedule?: { initialNow: number; detectedTimezone?: string };
};

type Locale = "pt" | "es";

function localeFor(language: string): Locale {
  return /^es(?:-|$)/i.test(language) ? "es" : "pt";
}

/** Rótulos e placeholders padrão quando a etapa Login não definiu um. */
const FIELD_DEFAULTS: Record<
  Locale,
  Record<FormField["key"], { label: string; placeholder: string }>
> = {
  pt: {
    name: { label: "Nome completo", placeholder: "Seu nome completo" },
    email: { label: "E-mail", placeholder: "Seu melhor e-mail" },
    whatsapp: { label: "WhatsApp", placeholder: "Seu telefone" },
  },
  es: {
    name: { label: "Nombre completo", placeholder: "Tu nombre completo" },
    email: { label: "Correo electrónico", placeholder: "Tu mejor correo electrónico" },
    whatsapp: { label: "WhatsApp", placeholder: "Tu teléfono" },
  },
};

const capLabel = "mb-1.5 block text-[12px] font-bold text-[color:var(--cap-ink)] sm:mb-2 sm:text-[15px] lg:mb-1.5";
/** Sem largura: quem usa decide (o seletor de DDI é estreito, o resto ocupa tudo). */
/** 16px em todas as larguras: abaixo disso o iPhone dá zoom na página ao
 *  tocar no campo — e o lead precisa dar pinça para voltar ao formulário. */
const capFieldBase =
  "rounded-[10px] border-[1.5px] border-[color:var(--cap-line)] bg-white px-4 py-2.5 text-[16px] text-[color:var(--cap-ink)] placeholder:text-[color:var(--cap-placeholder)] outline-none transition focus:border-[color:var(--cap-ink)] sm:py-[15px] lg:py-3.5";
const capInput = `w-full ${capFieldBase}`;

/** Formata o horário para a convenção visual de cada idioma. */
function hourLabel(time: string, locale: Locale): string {
  return locale === "es" ? time : time.replace(":", "h");
}

/** "Hoje às 13h30" quando é o mesmo dia no fuso; senão "qui., 19/06 às 19h15". */
function slotWhen(slot: JitSlot, timezone: string, nowMs: number, locale: Locale): string {
  if (slot.date === zonedParts(nowMs, timezone).date) {
    return locale === "es"
      ? `Hoy a las ${hourLabel(slot.time, locale)}`
      : `Hoje às ${hourLabel(slot.time, locale)}`;
  }
  const when = new Intl.DateTimeFormat(locale === "es" ? "es-ES" : "pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: timezone,
  }).format(new Date(slot.startMs));
  return locale === "es"
    ? `${when} a las ${hourLabel(slot.time, locale)}`
    : `${when} às ${hourLabel(slot.time, locale)}`;
}

/**
 * Linha de urgência sob o horário. Recalculada do relógio a cada segundo (e não
 * do `offsetSeconds` congelado na montagem), pra "COMEÇA EM 3 MINUTOS" andar
 * sozinho enquanto a pessoa preenche o formulário.
 */
function slotStatus(slot: JitSlot, nowMs: number, locale: Locale): { text: string; live: boolean } {
  const seconds = (slot.startMs - nowMs) / 1000;
  if (seconds <= 0) {
    return { text: locale === "es" ? "EN VIVO AHORA" : "AO VIVO AGORA", live: true };
  }
  if (seconds < 60) {
    return {
      text: locale === "es" ? "COMIENZA EN INSTANTES" : "COMEÇA EM INSTANTES",
      live: false,
    };
  }
  const mins = Math.ceil(seconds / 60);
  if (mins < 60) {
    return {
      text:
        locale === "es"
          ? `COMIENZA EN ${mins} MINUTO${mins > 1 ? "S" : ""}`
          : `COMEÇA EM ${mins} MINUTO${mins > 1 ? "S" : ""}`,
      live: false,
    };
  }
  const hours = Math.floor(mins / 60);
  return {
    text:
      locale === "es"
        ? `COMIENZA EN ${hours} HORA${hours > 1 ? "S" : ""}`
        : `COMEÇA EM ${hours} HORA${hours > 1 ? "S" : ""}`,
    live: false,
  };
}

/** Máscara brasileira: (11) 99999-9999. Outros DDIs ficam só com os dígitos. */
function maskPhone(raw: string, countryCode: string): string {
  const d = raw.replace(/\D/g, "").slice(0, countryCode === "+55" ? 11 : 15);
  if (countryCode !== "+55") return d;
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Relógio compartilhado: 1 tique por segundo, 0 no servidor. */
let clockNow = 0;

function subscribeToClock(onStoreChange: () => void) {
  const tick = () => {
    clockNow = Date.now();
    onStoreChange();
  };
  tick();
  const id = window.setInterval(tick, 1000);
  return () => window.clearInterval(id);
}

function getClockSnapshot() {
  return clockNow;
}

function getServerClockSnapshot() {
  return 0;
}

function CalendarIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="3"
        y="5"
        width="18"
        height="16"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="m6 15 6-6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mensagem única para "a requisição não chegou ao servidor". */
function networkError(locale: Locale) {
  return locale === "es"
    ? "No se pudo enviar. Comprueba tu conexión y vuelve a intentarlo."
    : "Não foi possível enviar. Confira sua conexão e toque de novo.";
}

/**
 * O estado carrega de volta o que a pessoa digitou. O React 19 zera o
 * formulário assim que a action termina — inclusive quando ela termina em erro
 * — então, sem devolver os valores, qualquer falha obrigava a redigitar nome e
 * e-mail no celular. É aí que a pessoa desiste.
 */
type FormState =
  | { error?: string; values?: { name: string; email: string }; redirecting?: boolean }
  | undefined;

/** Tempo máximo esperando o pixel antes de abrir a sala (rede lenta). */
const LEAD_WAIT_MS = 1500;
/** Folga para o envio do evento sair antes de a página ser trocada. */
const LEAD_FLUSH_MS = 300;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * A action só devolve `{ error }` quando a requisição CHEGA ao servidor. Se a
 * rede cai no meio — 4G oscilando, elevador, metrô — a promessa é rejeitada, e
 * sem nenhuma error boundary no projeto a página inteira ia junto, levando tudo
 * que a pessoa digitou. Aqui a falha vira mensagem no próprio formulário: os
 * campos não são controlados, então o que ela preencheu continua na tela.
 *
 * `unstable_rethrow` deixa passar os erros do próprio Next (navegação e
 * afins) em vez de tratá-los como falha de rede.
 */
async function submitRegistration(
  previous: FormState,
  formData: FormData,
  leadTargets?: LeadTargets
): Promise<FormState> {
  // O telefone é controlado por estado e sobrevive sozinho; nome e e-mail não.
  const values = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
  try {
    const result: RegistrationState = await createRegistration(previous, formData);
    if (result?.redirectTo) {
      // O Lead sai DAQUI, antes de abrir a sala: a URL da sala carrega o token
      // pessoal do inscrito e nenhum pixel deve vê-la. A navegação é completa
      // (não client-side) para os pixels desta página não seguirem para lá.
      if (result.leadEventId && leadTargets) {
        await Promise.race([trackLead(result.leadEventId, leadTargets), wait(LEAD_WAIT_MS)]);
        await wait(LEAD_FLUSH_MS);
      }
      window.location.assign(result.redirectTo);
      return { values, redirecting: true };
    }
    return result ? { ...result, values } : result;
  } catch (error) {
    unstable_rethrow(error);
    return {
      error: networkError(localeFor(String(formData.get("language") ?? ""))),
      values,
    };
  }
}

function includeLeadSource(form: HTMLFormElement) {
  const set = (name: string, value: string) => {
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    if (input) input.value = value;
  };

  set("origin", window.location.href);
  set("referrer", document.referrer);
  set("user_agent", navigator.userAgent);
}

export function SignupForm({
  webinarId,
  language,
  availableTimes,
  timezone,
  type,
  jitIntervalMinutes,
  durationSeconds,
  recurrenceEnabled,
  recurrenceFreq,
  recurrenceDays,
  formFields,
  detectedCountry,
  leadTargets,
  buttonLabel,
  buttonColor,
  buttonTextColor,
  christmasSchedule,
}: Props) {
  const locale = localeFor(language);
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    (previous, formData) => submitRegistration(previous, formData, leadTargets),
    undefined
  );
  // Depois do cadastro o botão segue "Confirmando…" até a sala abrir.
  const busy = pending || Boolean(state?.redirecting);

  // Os horários dependem de "agora", então só existem no cliente: no servidor o
  // relógio vale 0 e a caixa mostra "Carregando horários…". Sem isso o HTML do
  // servidor e o da hidratação divergiriam, e a contagem nasceria congelada.
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getServerClockSnapshot);
  const mounted = now > 0;

  const isJit = type === "just_in_time";
  const isWeekly =
    !isJit && recurrenceEnabled && recurrenceFreq === "weekly" && (recurrenceDays?.length ?? 0) > 0;
  const useSlots = isJit || isWeekly;
  // A lista se refaz a cada segundo. A página de captura só oferece sessões
  // futuras: no instante em que um horário começa, ele some e o próximo passa
  // a ser a opção selecionada.
  const slotsAnchor = Math.floor(now / 1_000);
  const slots = useMemo<JitSlot[]>(() => {
    if (!useSlots || !slotsAnchor) return [];
    const nowMs = slotsAnchor * 1_000;
    const generated = isJit
      ? [
          // No JIT, exibimos só o próximo intervalo — não uma sequência de
          // horários. Os horários configurados no painel (20:00 neste caso)
          // entram como sessões fixas adicionais.
          ...jitSlots({ intervalMinutes: jitIntervalMinutes, durationSeconds, timezone, nowMs, upcoming: 1 }),
          ...recurrenceSlots({
            times: availableTimes,
            days: [1, 2, 3, 4, 5, 6, 7],
            durationSeconds,
            timezone,
            nowMs,
            upcoming: 1,
          }),
        ]
      : recurrenceSlots({ times: availableTimes, days: recurrenceDays, durationSeconds, timezone, nowMs });

    // A mesma sessão pode coincidir com o intervalo (ex.: 20:00). Remove a
    // duplicata e mantém a lista cronológica.
    return [...new Map(generated.filter((s) => s.startMs > nowMs).map((s) => [s.startMs, s])).values()].sort(
      (a, b) => a.startMs - b.startMs
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotsAnchor, useSlots, isJit, jitIntervalMinutes, durationSeconds, timezone]);

  // A escolha é guardada pelo instante de início, não pelo índice: assim ela
  // sobrevive à lista se refazer, e cai na primeira sessão se aquela acabou.
  const [selectedStart, setSelectedStart] = useState<number | null>(null);
  const slot = slots.find((s) => s.startMs === selectedStart) ?? slots[0];

  const today = mounted ? zonedParts(now, timezone).date : "";
  const [pickedDate, setPickedDate] = useState("");
  const date = pickedDate || today;
  const [time, setTime] = useState(availableTimes[0] ?? "20:00");

  // DDI inicial: o país detectado no servidor (formulário em espanhol), com
  // México/Brasil como padrão quando não há detecção.
  const [countryId, setCountryId] = useState(() =>
    locale === "es" && detectedCountry && COUNTRIES.some((country) => country.id === detectedCountry)
      ? detectedCountry
      : locale === "es"
        ? "mx"
        : "br"
  );
  const [phone, setPhone] = useState("");
  const countryCode = COUNTRIES.find((country) => country.id === countryId)?.code ?? "+55";

  // Celular brasileiro tem 11 dígitos com DDD. Só avisa depois que a pessoa
  // começou a digitar — não recebe o lead com um erro antes da primeira tecla.
  const phoneIncomplete =
    countryCode === "+55" && phone.length > 0 && phone.replace(/\D/g, "").length < 11;

  const enabled = useMemo(() => {
    const byKey = new Map((formFields ?? []).map((f) => [f.key, f]));
    return (["name", "email", "whatsapp"] as const)
      .map((key) => {
        const f = byKey.get(key);
        return {
          key,
          enabled: f?.enabled ?? true,
          required: f?.required ?? key !== "whatsapp",
          label: f?.label?.trim() || FIELD_DEFAULTS[locale][key].label,
        };
      })
      .filter((f) => f.enabled);
  }, [formFields]);

  const field = (key: FormField["key"]) => enabled.find((f) => f.key === key);
  const nameField = field("name");
  const emailField = field("email");
  const phoneField = field("whatsapp");

  const status = slot && mounted ? slotStatus(slot, now, locale) : null;

  return (
    <form
      action={formAction}
      className="space-y-3.5 sm:space-y-5 lg:space-y-4"
      onSubmit={(event) => includeLeadSource(event.currentTarget)}
    >
      <input type="hidden" name="webinarId" value={webinarId} />
      <input type="hidden" name="language" value={language} />
      <input type="hidden" name="origin" defaultValue="" />
      <input type="hidden" name="referrer" defaultValue="" />
      <input type="hidden" name="user_agent" defaultValue="" />

      {/* ---- Escolha da sessão ---- */}
      {christmasSchedule ? (
        <ChristmasSessionPicker times={availableTimes} timezone={timezone} now={now} busy={busy} {...christmasSchedule} />
      ) : useSlots ? (
        <div>
          <span className={capLabel}>
            {locale === "es" ? "Elige tu fecha" : "Escolha sua data"}
          </span>
          {/* O servidor remonta o instante a partir de date + time. */}
          <input type="hidden" name="date" value={slot?.date ?? ""} />
          <input type="hidden" name="time" value={slot?.time ?? ""} />

          <div className="relative flex items-center gap-3 rounded-[12px] border-2 border-[color:var(--cap-ink)] bg-white px-4 py-2.5 sm:py-3 lg:py-2.5">
            <span className="text-[color:var(--cap-ink)]">
              <CalendarIcon />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-bold text-[color:var(--cap-ink)] sm:text-[17px]">
                {slot && mounted
                  ? slotWhen(slot, timezone, now, locale)
                  : locale === "es"
                    ? "Cargando horarios…"
                    : "Carregando horários…"}
              </span>
              {status && (
                <span
                  className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.06em] sm:text-[12px]"
                  style={{ color: status.live ? "#dc2626" : "var(--cap-live)" }}
                >
                  {status.text}
                </span>
              )}
            </span>
            <span className="text-[color:var(--cap-ink)]">
              <ChevronIcon />
            </span>

            {/* Select nativo por cima: o visual é o da caixa acima, mas quem abre
                é o seletor do sistema (melhor no celular e no teclado). */}
            {slots.length > 0 && (
              <select
                aria-label={locale === "es" ? "Elige tu fecha" : "Escolha sua data"}
                value={slot?.startMs ?? ""}
                onChange={(e) => setSelectedStart(Number(e.target.value))}
                className="absolute inset-0 h-full w-full cursor-pointer text-[16px] opacity-0"
              >
                {slots.map((s) => (
                  <option key={s.startMs} value={s.startMs}>
                    {`${slotWhen(s, timezone, now || s.startMs, locale)} — ${slotStatus(s, now || s.startMs, locale).text.toLowerCase()}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          {mounted && slots.length === 0 && (
            <p className="mt-2 text-[11px] text-[color:var(--cap-muted)] sm:text-[14px]">
              {locale === "es"
                ? "No hay ninguna sesión disponible ahora."
                : "Nenhuma sessão disponível agora."}
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={capLabel} htmlFor="cap-date">
              {locale === "es" ? "Elige tu fecha" : "Escolha sua data"}
            </label>
            <input
              id="cap-date"
              name="date"
              type="date"
              required
              value={date}
              min={date}
              onChange={(e) => setPickedDate(e.target.value)}
              className={`${capInput} [color-scheme:light]`}
            />
          </div>
          <div>
            <label className={capLabel} htmlFor="cap-time">
              {locale === "es" ? "Horario" : "Horário"}
            </label>
            <select
              id="cap-time"
              name="time"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={capInput}
            >
              {availableTimes.map((t) => (
                <option key={t} value={t}>
                  {hourLabel(t, locale)}
                </option>
              ))}
              {!availableTimes.includes(time) && <option value={time}>{hourLabel(time, locale)}</option>}
            </select>
          </div>
        </div>
      )}

      {/* ---- Dados ---- */}
      {!christmasSchedule && nameField && (
        <div>
          <label className={capLabel} htmlFor="cap-name">
            {nameField.label}
          </label>
          <input
            id="cap-name"
            name="name"
            required
            autoComplete="name"
            /* Repõe o que foi digitado quando a action volta com erro. */
            defaultValue={state?.values?.name ?? ""}
            placeholder={FIELD_DEFAULTS[locale].name.placeholder}
            className={capInput}
          />
        </div>
      )}

      {!christmasSchedule && emailField && (
        <div>
          <label className={capLabel} htmlFor="cap-email">
            {emailField.label}
          </label>
          <input
            id="cap-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            defaultValue={state?.values?.email ?? ""}
            /* O teclado do iPhone capitaliza a primeira letra por padrão. */
            autoCapitalize="none"
            spellCheck={false}
            placeholder={FIELD_DEFAULTS[locale].email.placeholder}
            className={capInput}
          />
        </div>
      )}

      {!christmasSchedule && phoneField && (
        <div>
          <label className={capLabel} htmlFor="cap-phone">
            {phoneField.label}
          </label>
          {/* O action lê um campo `phone` só: DDI + número entram já juntos. */}
          <input type="hidden" name="phone" value={phone ? `${countryCode} ${phone}` : ""} />
          <div className="flex gap-3">
            <select
              aria-label={locale === "es" ? "Código de país" : "Código do país"}
              value={countryId}
              onChange={(e) => {
                const nextCountryId = e.target.value;
                const nextCountryCode = COUNTRIES.find((country) => country.id === nextCountryId)?.code ?? "+55";
                setCountryId(nextCountryId);
                setPhone((p) => maskPhone(p, nextCountryCode));
              }}
              className={`${capFieldBase} w-[108px] shrink-0 px-3`}
            >
              {COUNTRIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.flag} {c.code} — {locale === "es" ? c.nameEs : c.name}
                </option>
              ))}
            </select>
            <input
              id="cap-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              required={phoneField.required}
              value={phone}
              onChange={(e) => setPhone(maskPhone(e.target.value, countryCode))}
              placeholder={FIELD_DEFAULTS[locale].whatsapp.placeholder}
              className={`${capInput} min-w-0 flex-1`}
            />
          </div>
          {/* Sem DDD o número passa na validação, mas o disparo nunca chega
              nessa pessoa: ela se inscreve e some. Avisa sem bloquear. */}
          {phoneIncomplete && (
            <p className="mt-1.5 text-[13px] text-[color:var(--cap-muted)]">
              {locale === "es"
                ? "Confirma el código de área; sin él, el enlace no llegará a tu WhatsApp."
                : "Confirme o DDD — sem ele o link não chega no seu WhatsApp."}
            </p>
          )}
        </div>
      )}

      {state?.error && (
        <p role="alert" className="rounded-[10px] border border-red-300 bg-red-50 px-4 py-3 text-[12px] text-red-700 sm:text-[15px]">
          {state.error}
        </p>
      )}

      {!christmasSchedule && <button
        type="submit"
        disabled={busy || (useSlots && mounted && slots.length === 0)}
        style={{ background: buttonColor, color: buttonTextColor }}
        className="w-full rounded-[10px] px-4 py-3.5 text-[13px] font-extrabold uppercase tracking-[0.02em] shadow-sm transition hover:brightness-[0.94] disabled:cursor-not-allowed disabled:opacity-60 sm:py-[17px] sm:text-[17px] lg:py-4"
      >
        {busy ? "Confirmando…" : buttonLabel}
      </button>}
    </form>
  );
}
