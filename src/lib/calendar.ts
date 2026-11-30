/**
 * "Adicionar à agenda" da aula. O objetivo é comparecimento: com o evento no
 * calendário, o próprio celular do lead lembra da aula (alarme 15 min antes),
 * sem depender só do disparo de WhatsApp/e-mail.
 */

export type CalendarEvent = {
  /** Identificador estável: reimportar atualiza o evento em vez de duplicar. */
  uid: string;
  title: string;
  startIso: string;
  durationSeconds: number;
  /** Link que leva para a aula (sala ou link pessoal do inscrito). */
  url: string;
  description?: string;
};

/** 2026-11-29T21:00:00.000Z → 20261129T210000Z */
function utcStamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function endMs(event: CalendarEvent): number {
  // Aula sem duração cadastrada ainda ocupa um bloco visível na agenda.
  return new Date(event.startIso).getTime() + Math.max(event.durationSeconds, 30 * 60) * 1000;
}

/** Link do Google Agenda já preenchido (abre a tela de salvar evento). */
export function googleCalendarUrl(event: CalendarEvent): string {
  const start = new Date(event.startIso).getTime();
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${utcStamp(start)}/${utcStamp(endMs(event))}`,
    details: [event.description, event.url].filter(Boolean).join("\n\n"),
    location: event.url,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Texto de propriedade iCalendar (RFC 5545 §3.3.11). */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Linhas de no máximo 75 bytes, continuadas com espaço (RFC 5545 §3.1). */
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  for (const char of line) {
    const limit = parts.length === 0 ? 75 : 74; // continuação perde 1 byte para o espaço
    if (encoder.encode(current + char).length > limit) {
      parts.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/** Arquivo .ics (Apple Agenda, Outlook, Google) com alarme 15 min antes. */
export function buildIcs(event: CalendarEvent, nowMs = Date.now()): string {
  const start = new Date(event.startIso).getTime();
  const description = [event.description, event.url].filter(Boolean).join("\n\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//autowebinar//agenda//PT",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${escapeText(event.uid)}`,
    `DTSTAMP:${utcStamp(nowMs)}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(endMs(event))}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `LOCATION:${escapeText(event.url)}`,
    `URL:${event.url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(event.title)}`,
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
