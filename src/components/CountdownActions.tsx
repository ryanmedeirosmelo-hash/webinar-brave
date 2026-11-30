"use client";

import { googleCalendarUrl } from "@/lib/calendar";
import { publicLocaleFor } from "@/lib/public-locale";

type Props = {
  title: string;
  startIso: string;
  durationSeconds: number;
  /** Arquivo .ics servido pelo app (link pessoal ou sala pública). */
  icsHref?: string | null;
  /** Convite do grupo de WhatsApp da turma. */
  whatsappGroupUrl?: string | null;
  language?: string | null;
};

const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-5 py-3 text-[15px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * O que fazer enquanto a aula não começa: guardar o horário na agenda (o
 * celular lembra 15 min antes) e entrar no grupo da turma. Os dois existem
 * para a mesma coisa: a pessoa que se inscreveu aparecer na hora.
 */
export function CountdownActions({
  title,
  startIso,
  durationSeconds,
  icsHref,
  whatsappGroupUrl,
  language,
}: Props) {
  const es = publicLocaleFor(language) === "es";
  if (!icsHref && !whatsappGroupUrl) return null;

  function openGoogleCalendar() {
    const pageUrl = `${window.location.origin}${window.location.pathname}`;
    const url = googleCalendarUrl({ uid: pageUrl, title, startIso, durationSeconds, url: pageUrl });
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="mt-6 w-full max-w-md space-y-3">
      {icsHref && (
        <div>
          <p className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-[var(--hw-muted)]">
            {es ? "Guárdalo en tu calendario" : "Salve na sua agenda"}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={openGoogleCalendar}
              className={`${buttonBase} border border-[var(--hw-border)] bg-[var(--hw-surface)] text-[var(--hw-text)] hover:border-[var(--hw-text)] focus-visible:outline-[var(--hw-text)]`}
            >
              <span aria-hidden>📅</span> Google Agenda
            </button>
            <a
              href={icsHref}
              className={`${buttonBase} border border-[var(--hw-border)] bg-[var(--hw-surface)] text-[var(--hw-text)] hover:border-[var(--hw-text)] focus-visible:outline-[var(--hw-text)]`}
            >
              <span aria-hidden>🍎</span> iPhone / Outlook
            </a>
          </div>
        </div>
      )}

      {whatsappGroupUrl && (
        <a
          href={whatsappGroupUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${buttonBase} w-full bg-[#25D366] text-[#0b2e17] hover:bg-[#1fbe5b] focus-visible:outline-[#25D366]`}
        >
          <svg viewBox="0 0 24 24" aria-hidden className="h-5 w-5 fill-current">
            <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.6.3a2.6 2.6 0 0 0-.8 1.9 4.5 4.5 0 0 0 .9 2.4 10.3 10.3 0 0 0 4 3.5c1.5.6 2 .7 2.8.6.4-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z" />
          </svg>
          {es ? "Entrar al grupo de WhatsApp" : "Entrar no grupo do WhatsApp"}
        </a>
      )}
    </div>
  );
}
