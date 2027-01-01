import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ADMIN_TIMEZONE } from "@/lib/brand";

const DAY = 86_400_000;
const isDay = (v: unknown): v is string => typeof v === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const shift = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** De `from` até o fim de `to`, no fuso do painel. Fim exclusivo. */
function between(from: string, to: string) {
  return {
    start: fromZonedTime(`${from}T00:00:00`, ADMIN_TIMEZONE),
    end: fromZonedTime(`${shift(to, 1)}T00:00:00`, ADMIN_TIMEZONE),
  };
}
const today = () => formatInTimeZone(new Date(), ADMIN_TIMEZONE, "yyyy-MM-dd");

/** Últimos `days` dias, hoje incluído. */
export const presetRange = (days: number) => between(shift(today(), 1 - days), today());

export const PRESETS = [1, 7, 30, 90];
export function readPeriod(query: { dias?: string | string[]; de?: string | string[]; ate?: string | string[] }) {
  const { de, ate } = query;
  if (isDay(de) && isDay(ate) && de <= ate && Date.parse(ate) - Date.parse(de) <= 366 * DAY) {
    return { preset: null, from: de, to: ate, ...between(de, ate) };
  }
  const preset = PRESETS.includes(Number(query.dias)) ? Number(query.dias) : 7;
  return { preset, from: shift(today(), 1 - preset), to: today(), ...presetRange(preset) };
}
