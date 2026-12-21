"use client";

import { useMemo } from "react";
import { nextDailySessions, validTimeZone } from "@/lib/christmas-sessions";
import styles from "./ChristmasCapture.module.css";

export function ChristmasSessionPicker({
  times,
  timezone,
  detectedTimezone,
  initialNow,
  now,
  busy,
}: {
  times: string[];
  timezone: string;
  detectedTimezone?: string;
  initialNow: number;
  now: number;
  busy: boolean;
}) {
  const minute = Math.floor((now || initialNow) / 60_000);
  const localTimezone = (now && validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone))
    || detectedTimezone || timezone;
  const slots = useMemo(
    () => nextDailySessions(times, timezone, minute * 60_000),
    [times, timezone, minute],
  );
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "short", timeZone: localTimezone }),
    [localTimezone],
  );
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: localTimezone }),
    [localTimezone],
  );
  return (
    <fieldset className={styles.schedule} disabled={busy}>
      <legend>Elige tu horario</legend>
      <p className={styles.localTime}>Horarios en tu hora local</p>
      <div className={styles.slots}>
        {slots.map(({ startMs }) => (
          <button key={startMs} type="submit" name="scheduledSession" value={startMs} className={styles.slot}>
            <span>
              <strong>{timeFormat.format(startMs)}</strong>
              <small>{dateFormat.format(startMs)}</small>
            </span>
            <span aria-hidden="true">→</span>
          </button>
        ))}
      </div>
      <button type="submit" name="scheduledSession" value="immediate" className={styles.immediate}>
        Empieza en 1 minuto <span aria-hidden="true">→</span>
      </button>
      {busy && <p role="status" className={styles.localTime}>Abriendo tu sala…</p>}
    </fieldset>
  );
}
