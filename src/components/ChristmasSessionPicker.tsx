"use client";

import { useId, useMemo, useState } from "react";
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
  const dropdownId = useId();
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
  const expired = selected !== "immediate" && !slots.some(({ startMs }) => String(startMs) === selected);

  return (
    <fieldset className={styles.schedule} disabled={busy}>
      <label htmlFor={dropdownId}>Elige tu horario</label>
      <select
        id={dropdownId}
        name="scheduledSession"
        className={styles.dropdown}
        value={expired ? "" : selected}
        onChange={(event) => setSelected(event.target.value)}
        aria-describedby={dropdownId + "-timezone"}
        required
      >
        {expired && <option value="" disabled>Elige otro horario</option>}
        <option value="immediate">Empieza en 1 minuto</option>
        {slots.map(({ startMs }) => (
          <option key={startMs} value={startMs}>
            {dateFormat.format(startMs)} · {timeFormat.format(startMs)}
          </option>
        ))}
      </select>
      <p id={dropdownId + "-timezone"} className={styles.localTime}>
        {expired ? "El horario que elegiste ya pasó." : "Horarios en tu hora local"}
      </p>
      <button type="submit" className={styles.enter} disabled={expired}>
        {busy ? "Abriendo tu sala…" : "Entrar a la sala"}
      </button>
    </fieldset>
  );
}
