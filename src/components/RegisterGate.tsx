"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { LivePlayer } from "./LivePlayer";
import { displayTitle } from "./Brand";
import {
  HwAvatar,
  HwChip,
  HwCountdownScreen,
  HwEndedScreen,
  HwLiveBadge,
  HwPage,
  hwButton,
  hwInput,
} from "./HwKit";
import { registerForSession } from "@/app/actions/registrations";
import { getRecordedPlaybackPosition } from "@/app/actions/heartbeat";
import { SupportBox } from "./SupportBox";
import { TimedOffer } from "./TimedOffer";
import { trackLead, type LeadTargets } from "./LeadTracking";
import { CountdownActions } from "./CountdownActions";
import {
  nextSessionStart,
  zonedParts,
  lastEndedSessionToday,
  postLiveOfferOpen,
  POST_LIVE_OFFER_UNTIL,
  REGISTRATION_LEAD_MS,
} from "@/lib/time";
import type { PublicWebinar, RoomChatMessage, RoomOffer, RoomSale } from "@/types/db";
import type { VideoHint } from "@/lib/video-access";
import { FREE_ENTRY_DATES, FREE_ENTRY_SLUGS, PRE_COUNTDOWN_SLUGS } from "@/lib/brand";
import { publicLocaleFor } from "@/lib/public-locale";

type SavedPerson = { name: string; email: string; phone: string };
type SavedSession = { iso: string; token: string };

type DraftView = "cadastro" | "contagem" | "aovivo" | "encerrada";

type Props = {
  draftView?: DraftView;
  /** Sem `integrations`: este componente roda no navegador do lead. */
  webinar: PublicWebinar;
  /** O que se sabe do vídeo antes de recebê-lo; a URL vem do servidor na hora da aula. */
  videoHint: VideoHint;
  /** WhatsApp de suporte já resolvido no servidor a partir das integrações. */
  supportWhatsapp?: string | null;
  /** Pixels/GTM ligados neste webinar — recebem o evento de Lead. */
  leadTargets?: LeadTargets;
  /** Convite do grupo de WhatsApp da turma, exibido na contagem. */
  whatsappGroupUrl?: string | null;
  messages: RoomChatMessage[];
  offers: RoomOffer[];
  sales: RoomSale[];
};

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

function subscribeToHydration() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerHydrationSnapshot() {
  return false;
}

function readSavedValue<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

/** Progresso que o player gravou neste navegador para a inscrição atual. */
function savedPlaybackPosition(token: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const value = Number(localStorage.getItem(`aw_watch_position:${token}`));
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  } catch {
    return 0;
  }
}

function browserLeadSource() {
  return {
    origin: window.location.href,
    referrer: document.referrer,
    userAgent: navigator.userAgent,
  };
}

function fmtWhen(ms: number, tz: string, language?: string | null): string {
  return new Intl.DateTimeFormat(publicLocaleFor(language) === "es" ? "es-ES" : "pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  }).format(new Date(ms));
}

export function RegisterGate({
  webinar,
  videoHint,
  supportWhatsapp,
  leadTargets,
  whatsappGroupUrl,
  messages,
  offers,
  sales,
  draftView,
}: Props) {
  const locale = publicLocaleFor(webinar.language);
  // Evita mismatch de hidratação: só calcula horários após montar no cliente.
  const mounted = useSyncExternalStore(
    subscribeToHydration,
    getClientSnapshot,
    getServerHydrationSnapshot
  );
  const now = useSyncExternalStore(subscribeToClock, getClockSnapshot, getServerClockSnapshot);

  const cacheKey = `aw_reg:${webinar.id}`;
  const sessionKey = `aw_reg_session:${webinar.id}`;
  const [person, setPerson] = useState<SavedPerson | null>(() =>
    draftView ? null : readSavedValue<SavedPerson>(cacheKey)
  );
  const [session, setSession] = useState<SavedSession | null>(() =>
    draftView ? null : readSavedValue<SavedSession>(sessionKey)
  );
  const [hasRecordedProgress, setHasRecordedProgress] = useState(() =>
    !draftView && !!session && savedPlaybackPosition(session.token) > 0
  );
  const [pending, setPending] = useState(false);
  /** Inscreveu-se agora pelo formulário: a contagem confirma a inscrição. */
  const [justRegistered, setJustRegistered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A re-inscrição automática da semana falhou: a pessoa entraria sem existir
   *  como lead, então precisa de um caminho para tentar de novo. */
  const [sessionFailed, setSessionFailed] = useState(false);
  /** Contador que refaz a tentativa quando a pessoa toca em "tentar de novo". */
  const [sessionRetry, setSessionRetry] = useState(0);
  /** Quantidade de dígitos já digitados no telefone (o campo segue não
   *  controlado — isto só alimenta o aviso de DDD faltando). */
  const [phoneDigits, setPhoneDigits] = useState(0);

  const tz = webinar.timezone;

  // O navegador responde de imediato. Em outro aparelho, confirmamos o ponto
  // remoto antes de liberar a continuidade após o encerramento da turma.
  useEffect(() => {
    if (draftView || !webinar.resume_progress_enabled || !session) {
      setHasRecordedProgress(false);
      return;
    }

    const localPosition = savedPlaybackPosition(session.token);
    setHasRecordedProgress(localPosition > 0);
    let cancelled = false;
    getRecordedPlaybackPosition(session.token)
      .then((position) => {
        if (!cancelled && position > 0) setHasRecordedProgress(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [draftView, session?.token, webinar.resume_progress_enabled]);

  // Próxima sessão recalculada a cada tique (rola sozinha quando a aula acaba).
  const startMs = mounted ? nextSessionStart(webinar, now).getTime() : 0;
  const startIso = startMs ? new Date(startMs).toISOString() : "";
  // A próxima sessão é HOJE? Só nesse caso mostramos timer/sala; fora do dia do
  // evento (e depois que a aula de hoje acaba) fica a tela "encerrada", até
  // 00:00 do próximo dia de evento — quando a sessão volta a ser "hoje".
  const sessionIsToday =
    draftView ? true :
    mounted && zonedParts(startMs, tz).date === zonedParts(now, tz).date;
  const windowOpen = draftView ? draftView === "cadastro" : mounted && now >= startMs - REGISTRATION_LEAD_MS;
  const freeEntry =
    !draftView && mounted &&
    (FREE_ENTRY_SLUGS.has(webinar.slug) || FREE_ENTRY_DATES.has(zonedParts(now, tz).date));

  // Assim que a aula de hoje acaba, `nextSessionStart` pula pra próxima semana e
  // esta tela vira "encerrada" — é AQUI que a espectadora cai no segundo em que
  // a sala fecha. A oferta da live que acabou continua na tela até as 22:00.
  const endedToday = mounted ? lastEndedSessionToday(webinar, now) : null;
  const offerAfterEnd = !!endedToday && postLiveOfferOpen(endedToday.getTime(), tz, now);
  // Quando o webinar libera continuidade, quem entrou na turma e já acumulou
  // progresso pode voltar mesmo depois do fim do horário global. Quem nunca
  // abriu a aula continua vendo a próxima turma, sem transformar o link em replay.
  const resumeEndedSession =
    !draftView &&
    webinar.resume_progress_enabled &&
    !!endedToday &&
    !!session &&
    session.iso === endedToday.toISOString() &&
    (hasRecordedProgress || savedPlaybackPosition(session.token) > 0);

  // Cadastrado (cache): garante uma inscrição pra sessão de hoje quando a janela
  // abre — assim a presença/identidade é registrada toda semana sem repreencher.
  useEffect(() => {
    if (!mounted || !person || !sessionIsToday || !windowOpen || !startIso) return;
    if (session && session.iso === startIso) return; // já temos token desta sessão
    const { date, time } = zonedParts(startMs, tz);
    let cancelled = false;
    registerForSession({
      webinarId: webinar.id,
      name: person.name,
      email: person.email,
      phone: person.phone,
      date,
      time,
      ...browserLeadSource(),
    })
      .then((r) => {
        if (cancelled) return;
        // Falha aqui significava a pessoa assistindo à aula sem existir como
        // lead: sem nome, sem e-mail, sem telefone, contada como anônima. Ela
        // não via erro e o painel também não. Agora fica registrado para o
        // aviso na sala, que oferece tentar de novo.
        if (!r.ok) return setSessionFailed(true);
        const s = { iso: r.scheduledStartAtIso, token: r.token };
        setSession(s);
        setSessionFailed(false);
        try {
          localStorage.setItem(sessionKey, JSON.stringify(s));
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        if (!cancelled) setSessionFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, person, sessionIsToday, windowOpen, startIso, sessionRetry]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    const email = String(fd.get("email") ?? "").trim();
    const phone = String(fd.get("phone") ?? "").trim();
    if (name.length < 2) return setError("Informe seu nome.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("E-mail inválido.");
    if (phone.replace(/\D/g, "").length < 8) return setError("Informe um telefone válido com DDD.");

    setPending(true);
    const { date, time } = zonedParts(startMs, tz);
    let r: Awaited<ReturnType<typeof registerForSession>>;
    try {
      r = await registerForSession({
        webinarId: webinar.id,
        name,
        email,
        phone,
        date,
        time,
        ...browserLeadSource(),
      });
    } catch {
      // Sem isto, uma queda de rede (4G oscilando, elevador, metrô) matava a
      // função no `await`: `setPending(false)` nunca rodava e o botão ficava
      // preso em "Confirmando…" para sempre, sem mensagem nenhuma.
      return setError("Não foi possível enviar. Confira sua conexão e toque de novo.");
    } finally {
      setPending(false);
    }
    if (!r.ok) return setError(r.error);
    // Só o cadastro feito agora pelo formulário conta como Lead — a
    // re-inscrição silenciosa de cada semana não infla as conversões.
    if (r.isNew && leadTargets && !draftView) trackLead(r.leadEventId, leadTargets);
    setJustRegistered(true);

    const p = { name, email, phone };
    const s = { iso: r.scheduledStartAtIso, token: r.token };
    setPerson(p);
    setSession(s);
    setSessionFailed(false);
    try {
      localStorage.setItem(cacheKey, JSON.stringify(p));
      localStorage.setItem(sessionKey, JSON.stringify(s));
    } catch {
      /* ignore */
    }
  }

  const brandName = webinar.presenter_name || displayTitle(webinar.title);
  const title = displayTitle(webinar.title);

  const shell = (content: React.ReactNode) => (
    <HwPage
      logoUrl={webinar.logo_url}
      brandName={brandName}
      presenterName={webinar.presenter_name}
      language={webinar.language}
    >
      {content}
    </HwPage>
  );

  // ---- Enquanto não montou: placeholder neutro (sem horário) ----
  if (!mounted) {
    return shell(
      <p className="px-5 py-24 text-center text-[15px] text-[var(--hw-muted)]">
        {locale === "es" ? "Cargando…" : "Carregando…"}
      </p>
    );
  }

  if (resumeEndedSession && session) {
    return (
      <LivePlayer
        title={webinar.title}
        presenterName={webinar.presenter_name}
        presenterAvatarUrl={webinar.presenter_avatar_url}
        posterUrl={webinar.capture_image_url}
        brandName={brandName}
        logoUrl={webinar.logo_url}
        webinarId={webinar.id}
        registrationToken={session.token}
        initialResumeSeconds={savedPlaybackPosition(session.token)}
        hasStarted
        resumeProgressEnabled={webinar.resume_progress_enabled}
        viewerName={person?.name ?? null}
        supportWhatsapp={supportWhatsapp}
        language={webinar.language}
        thankYouPath={`/obrigado/${webinar.slug}`}
        videoHint={videoHint}
        videoAccess={{ kind: "registration", token: session.token }}
        durationSeconds={webinar.duration_seconds}
        scheduledStartAtIso={session.iso}
        timezone={tz}
        messages={messages}
        offers={offers}
        sales={sales}
        salesTitle={webinar.sales_notification_title}
        autoplay={webinar.video_autoplay}
        fullscreen={webinar.video_fullscreen}
        audience={{
          enabled: webinar.audience_enabled,
          mode: webinar.audience_mode,
          min: webinar.audience_min,
          max: webinar.audience_max,
        }}
      />
    );
  }

  // ---- Fora do dia do evento (ou aula de hoje já acabou) → "encerrada" ----
  // Fica assim até 00:00 do próximo dia de evento, quando a sessão vira "hoje".
  // Exceção: aula avulsa divulgada com antecedência (PRE_COUNTDOWN_SLUGS) segue
  // adiante e cai na contagem regressiva — mas só enquanto NADA encerrou hoje.
  const preCountdown = !draftView && PRE_COUNTDOWN_SLUGS.has(webinar.slug) && !endedToday;
  if (!sessionIsToday && !preCountdown) {
    return shell(
      <HwEndedScreen
        title={title}
        note={
          locale === "es"
            ? "Mantente atento a tu correo: te avisaremos cuando comience la próxima clase."
            : "Fique de olho no seu e-mail — avisamos assim que a próxima turma abrir."
        }
        offerNote={
          locale === "es"
            ? `La condición presentada en la clase estará disponible hasta las ${POST_LIVE_OFFER_UNTIL} de hoy.`
            : `A condição apresentada na aula fica liberada até as ${POST_LIVE_OFFER_UNTIL} de hoje.`
        }
        language={webinar.language}
        offer={
          offerAfterEnd && endedToday ? (
            <TimedOffer
              offers={offers}
              elapsed={webinar.duration_seconds - 1}
              webinarId={webinar.id}
              registrationToken={
                session?.iso === endedToday.toISOString() ? session.token : null
              }
              sessionStartIso={endedToday.toISOString()}
              stacked
              language={webinar.language}
            />
          ) : null
        }
        support={<SupportBox whatsapp={supportWhatsapp} language={webinar.language} />}
      />
    );
  }

  const token = session && session.iso === startIso ? session.token : null;

  if (draftView === "aovivo" || draftView === "encerrada") {
    // Revisão local: no "ao vivo" adianta o relógio até a hora da oferta (quando
    // ela cabe na aula), pra conferir o card com o link real de checkout.
    const primeiraOferta = offers.find((o) => !o.disabled);
    const segsAoVivo =
      primeiraOferta && primeiraOferta.show_at_seconds + 5 < webinar.duration_seconds
        ? primeiraOferta.show_at_seconds + 5
        : 30;
    const draftStart = new Date(
      now - (draftView === "aovivo" ? segsAoVivo : webinar.duration_seconds + 5) * 1000
    ).toISOString();
    return (
      <LivePlayer
        title={webinar.title}
        presenterName={webinar.presenter_name}
        presenterAvatarUrl={webinar.presenter_avatar_url}
        posterUrl={webinar.capture_image_url}
        language={webinar.language}
        brandName={brandName}
        logoUrl={webinar.logo_url}
        webinarId={webinar.id}
        videoHint={videoHint}
        videoAccess={{ kind: "draft", webinarId: webinar.id }}
        durationSeconds={webinar.duration_seconds}
        scheduledStartAtIso={draftStart}
        timezone={tz}
        messages={messages}
        offers={offers}
        sales={sales}
        salesTitle={webinar.sales_notification_title}
        autoplay={webinar.video_autoplay}
        fullscreen={webinar.video_fullscreen}
        draftMode
        resumeProgressEnabled={webinar.resume_progress_enabled}
        supportWhatsapp={supportWhatsapp}
        thankYouPath={`/obrigado/${webinar.slug}`}
        audience={{ enabled: webinar.audience_enabled, mode: webinar.audience_mode, min: webinar.audience_min, max: webinar.audience_max }}
      />
    );
  }

  // ---- Dia do evento + cadastrado (ou ENTRADA LIVRE) → vai direto pra sala ----
  if (!draftView && (person || freeEntry)) {
    return (
      <>
        {/* Só aparece quando a inscrição desta turma não foi confirmada: sem
            ela a pessoa assiste como anônima e some do seu funil. */}
        {sessionFailed && !token && (
          <div className="sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-[var(--hw-red)] px-4 py-2.5 text-center text-[13px] font-medium text-white">
            <span>
              {locale === "es"
                ? "No pudimos confirmar tu inscripción en esta clase."
                : "Não conseguimos confirmar sua inscrição nesta aula."}
            </span>
            <button
              type="button"
              onClick={() => setSessionRetry((n) => n + 1)}
              className="rounded-full bg-white/20 px-3 py-1 font-semibold underline-offset-2 hover:bg-white/30"
            >
              {locale === "es" ? "Intentar de nuevo" : "Tentar de novo"}
            </button>
          </div>
        )}
        <LivePlayer
          title={webinar.title}
          presenterName={webinar.presenter_name}
          presenterAvatarUrl={webinar.presenter_avatar_url}
          posterUrl={webinar.capture_image_url}
          brandName={brandName}
          logoUrl={webinar.logo_url}
          webinarId={webinar.id}
          registrationToken={token}
          calendarIcsHref={token ? `/agenda/${encodeURIComponent(token)}` : null}
          whatsappGroupUrl={whatsappGroupUrl}
          justRegistered={justRegistered}
          resumeProgressEnabled={webinar.resume_progress_enabled}
          viewerName={person?.name ?? null}
          supportWhatsapp={supportWhatsapp}
          language={webinar.language}
          thankYouPath={`/obrigado/${webinar.slug}`}
          videoHint={videoHint}
          videoAccess={
            token
              ? { kind: "registration", token }
              : { kind: "room", webinarId: webinar.id, sessionStartIso: startIso }
          }
          durationSeconds={webinar.duration_seconds}
          scheduledStartAtIso={startIso}
          timezone={tz}
          messages={messages}
          offers={offers}
          sales={sales}
          salesTitle={webinar.sales_notification_title}
          autoplay={webinar.video_autoplay}
          fullscreen={webinar.video_fullscreen}
          audience={{
            enabled: webinar.audience_enabled,
            mode: webinar.audience_mode,
            min: webinar.audience_min,
            max: webinar.audience_max,
          }}
        />
      </>
    );
  }

  // ---- Dia do evento + não cadastrado + janela fechada → timer da aula ----
  if (!windowOpen) {
    return shell(
      <HwCountdownScreen
        title={title}
        ms={startMs - now}
        presenterName={webinar.presenter_name}
        presenterAvatarUrl={webinar.presenter_avatar_url}
        language={webinar.language}
        actions={
          <CountdownActions
            title={title}
            startIso={startIso}
            durationSeconds={webinar.duration_seconds}
            whatsappGroupUrl={whatsappGroupUrl}
            language={webinar.language}
          />
        }
      />
    );
  }

  // ---- Dia do evento + janela aberta → formulário (nome/email/telefone) ----
  return shell(
    <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 py-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:py-16">
      {/* ---- Hero ---- */}
      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <HwLiveBadge label={locale === "es" ? "Clase en vivo" : "Aula ao vivo"} language={webinar.language} />
          <HwChip>{locale === "es" ? "Gratis" : "Gratuita"}</HwChip>
          <HwChip>{locale === "es" ? "Plazas limitadas" : "Vagas limitadas"}</HwChip>
        </div>

        <h1 className="text-[34px] font-bold leading-[1.15] tracking-tight sm:text-[44px] lg:text-[52px]">
          {title}
        </h1>

        {webinar.description && (
          <p className="max-w-xl text-[17px] leading-relaxed text-[var(--hw-muted)]">
            {webinar.description}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <div className="flex items-center gap-3">
            <HwAvatar
              name={brandName}
              size={44}
              presenterName={webinar.presenter_name}
              presenterAvatarUrl={webinar.presenter_avatar_url}
            />
            <div className="leading-tight">
              <p className="text-[15px] font-semibold">{brandName}</p>
              <p className="text-[13px] text-[var(--hw-muted)]">
                {locale === "es" ? "Presenta" : "Quem apresenta"}
              </p>
            </div>
          </div>
          <span className="hidden h-9 w-px bg-[var(--hw-border)] sm:block" />
          <div className="flex items-center gap-2 rounded-xl bg-[var(--hw-chip)] px-3.5 py-2 text-[14px] font-medium">
            <span aria-hidden>🗓️</span>
            <span className="capitalize">
              {locale === "es" ? "Hoy, " : "Hoje, "}{fmtWhen(startMs, tz, webinar.language)}
            </span>
          </div>
        </div>

        <ul className="grid gap-2.5 pt-2 text-[15px] text-[var(--hw-muted)]">
          {[
            locale === "es" ? "Transmisión en vivo, sin grabación posterior" : "Transmissão ao vivo, sem gravação depois",
            locale === "es" ? "Condición especial disponible solo durante la clase" : "Condição especial liberada só durante a aula",
            locale === "es" ? "Chat abierto para resolver dudas" : "Chat aberto para tirar dúvidas",
          ].map((t) => (
            <li key={t} className="flex items-center gap-2.5">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-[var(--hw-red)] text-[11px] font-bold text-white">
                ✓
              </span>
              {t}
            </li>
          ))}
        </ul>
      </section>

      {/* ---- Formulário ---- */}
      <section>
        <div
          className="rounded-2xl border border-[var(--hw-border)] bg-[var(--hw-surface)] p-6 sm:p-8"
          style={{ boxShadow: "var(--hw-shadow)" }}
        >
          <p className="text-[12px] font-bold uppercase tracking-widest text-[var(--hw-red)]">
            {locale === "es" ? "Inscripción gratuita" : "Inscrição gratuita"}
          </p>
          <h2 className="mt-1.5 text-[26px] font-bold tracking-tight">
            {locale === "es" ? "Asegura tu plaza" : "Garanta sua vaga"}
          </h2>
          <p className="mt-1.5 text-[14px] leading-relaxed text-[var(--hw-muted)]">
            {locale === "es"
              ? "Completa tus datos para entrar en la clase. Accederás directamente a la sala y no tendrás que volver a rellenarlos en este dispositivo."
              : "Preencha para entrar na aula. Você cai direto na sala — não precisa preencher de novo neste aparelho."}
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-[14px] font-medium">
                {locale === "es" ? "Nombre" : "Nome"}
              </label>
              <input
                name="name"
                required
                autoComplete="name"
                placeholder={locale === "es" ? "Tu nombre" : "Seu nome"}
                className={hwInput}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[14px] font-medium">E-mail</label>
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                /* O teclado do iPhone capitaliza a primeira letra por padrão. */
                autoCapitalize="none"
                spellCheck={false}
                placeholder="voce@email.com"
                className={hwInput}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[14px] font-medium">
                {locale === "es" ? "Teléfono (WhatsApp)" : "Telefone (WhatsApp)"}
              </label>
              <input
                name="phone"
                type="tel"
                required
                autoComplete="tel"
                inputMode="tel"
                onChange={(e) => setPhoneDigits(e.target.value.replace(/\D/g, "").length)}
                placeholder={locale === "es" ? "Tu teléfono" : "(11) 99999-9999"}
                className={hwInput}
              />
              {/* Sem DDD o número passa na validação, mas o disparo nunca chega
                  nessa pessoa: ela se inscreve e some. Avisa sem bloquear. */}
              {phoneDigits > 0 && phoneDigits < 11 && (
                <p className="mt-1.5 text-[13px] text-[var(--hw-muted)]">
                  {locale === "es"
                    ? "Confirma el código de área; sin él, el enlace no llegará a tu WhatsApp."
                    : "Confirme o DDD — sem ele o link não chega no seu WhatsApp."}
                </p>
              )}
            </div>

            {error && (
              <p className="rounded-xl border border-[var(--hw-red)]/30 bg-[var(--hw-red)]/10 px-3 py-2 text-[14px] text-[var(--hw-red)]">
                {error}
              </p>
            )}

            <button type="submit" disabled={pending} className={`${hwButton} w-full py-3.5 text-[16px]`}>
              {pending
                ? locale === "es"
                  ? "Confirmando…"
                  : "Confirmando..."
                : `${webinar.capture_button_label || (locale === "es" ? "Entrar en la clase" : "Entrar na aula")} →`}
            </button>

            <p className="text-center text-[12px] text-[var(--hw-muted)]">
              {locale === "es"
                ? "🔒 Tus datos se utilizan únicamente para acceder a la clase."
                : "🔒 Seus dados são usados só para o acesso à aula."}
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}
