import { buildScheduledStartAt, zonedParts } from "./time";

export const PORTUGUESE_CHRISTMAS_TIMES = ["16:00", "18:00"];

export function isChristmasSessions(slug: string | undefined): boolean {
  return slug === "especial-de-navidad-sesiones" || slug === "especial-de-navidad-sesiones-api" || slug === "especial-natal-s" || slug === "classe-protocolo-sesiones";
}

export function nextDailySessions(times: string[], timezone: string, now: number) {
  const { date } = zonedParts(now, timezone);
  const tomorrow = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);

  return [...new Set(times)].map((time) => {
    const today = buildScheduledStartAt(date, time, timezone).getTime();
    const sessionDate = today > now ? date : tomorrow;
    return {
      date: sessionDate,
      time,
      startMs: today > now ? today : buildScheduledStartAt(tomorrow, time, timezone).getTime(),
    };
  }).sort((a, b) => a.startMs - b.startMs);
}

export function validTimeZone(value: string | null | undefined) {
  if (!value) return undefined;
  try {
    return new Intl.DateTimeFormat("es", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}
