import { buildIcs, type CalendarEvent } from "@/lib/calendar";
import { displayTitle } from "@/components/Brand";
import { publicLocaleFor } from "@/lib/public-locale";
import type { Webinar } from "@/types/db";

type CalendarWebinar = Pick<Webinar, "id" | "title" | "duration_seconds" | "presenter_name" | "language">;

/** Evento da aula com textos no idioma do webinar. */
export function webinarCalendarEvent(
  webinar: CalendarWebinar,
  { uid, startIso, url }: { uid: string; startIso: string; url: string }
): CalendarEvent {
  const es = publicLocaleFor(webinar.language) === "es";
  const presenter = webinar.presenter_name?.trim();
  const intro = es
    ? `Clase en vivo${presenter ? ` con ${presenter}` : ""}. Entra por este enlace a la hora de inicio:`
    : `Aula ao vivo${presenter ? ` com ${presenter}` : ""}. Entre por este link no horário:`;
  return {
    uid,
    title: displayTitle(webinar.title),
    startIso,
    durationSeconds: webinar.duration_seconds,
    url,
    description: intro,
  };
}

/** Resposta .ics que o iPhone/Android abre direto no app de agenda. */
export function icsResponse(event: CalendarEvent): Response {
  return new Response(buildIcs(event), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="aula.ics"',
      "cache-control": "private, no-store",
    },
  });
}
