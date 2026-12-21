"use client";

import { useMemo, useState } from "react";
import { nextDailySessions, validTimeZone } from "@/lib/christmas-sessions";
import styles from "./ChristmasCapture.module.css";

export function ChristmasSessionPicker({
  times,
  timezone,
  detectedTimezone,
  initialNow,
  now,
}: {
  times: string[];
  timezone: string;
  detectedTimezone?: string;
  initialNow: number;
  now: number;
}) {
  const [selected, setSelected] = useState("immediate");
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
  const expired = selected !== "immediate" && !slots.some((slot) => String(slot.startMs) === selected);

  return (
    <fieldset className={styles.schedule}>
      <legend>Elige tu horario</legend>
      <label className={styles.immediate}>
        <input type="radio" name="scheduledSession" value="immediate" checked={selected === "immediate"} onChange={() => setSelected("immediate")} required />
        <span>
          <strong>Empieza en 1 minuto</strong>
          <small>La cuenta regresiva empieza al registrarte.</small>
        </span>
      </label>
      <p className={styles.localTime}>O reserva otra sesión · hora local</p>
      <div className={styles.slots}>
        {slots.map(({ startMs }) => (
          <label key={startMs}>
            <input type="radio" name="scheduledSession" value={startMs} checked={selected === String(startMs)} onChange={() => setSelected(String(startMs))} required />
            <span>
              <strong>{timeFormat.format(startMs)}</strong>
              <small>{dateFormat.format(startMs)}</small>
            </span>
          </label>
        ))}
      </div>
      {expired && <p role="status" className={styles.localTime}>El horario que elegiste ya pasó. Selecciona otro para continuar.</p>}
    </fieldset>
  );
}
