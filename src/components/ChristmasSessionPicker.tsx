"use client";

import { useId, useMemo, useState } from "react";
import { nextDailySessions, validTimeZone } from "@/lib/christmas-sessions";
import { COUNTRIES } from "@/lib/countries";
import { zonedParts } from "@/lib/time";
import { CalendarIcon, ChevronIcon } from "./ScheduleIcons";
import styles from "./ChristmasCapture.module.css";

export function ChristmasSessionPicker({
  times,
  timezone,
  detectedTimezone,
  detectedCountry,
  initialNow,
  now,
  busy,
}: {
  times: string[];
  timezone: string;
  detectedTimezone?: string;
  detectedCountry?: string | null;
  initialNow: number;
  now: number;
  busy: boolean;
}) {
  const dropdownId = useId();
  const [step, setStep] = useState(false);
  const [country, setCountry] = useState(() =>
    detectedCountry && COUNTRIES.some((item) => item.id === detectedCountry) ? detectedCountry : "mx"
  );
  const [phone, setPhone] = useState("");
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
  const selectedSlot = slots.find(({ startMs }) => String(startMs) === selected);
  const immediate = selected === "immediate";
  const expired = !immediate && !selectedSlot;
  const current = now || initialNow;
  const selectedStart = selectedSlot?.startMs ?? current + 27_000;
  const isToday = zonedParts(selectedStart, localTimezone).date === zonedParts(current, localTimezone).date;
  const selectedLabel = expired
    ? "Elige otro horario"
    : `${isToday ? "Hoy" : dateFormat.format(selectedStart)} a las ${timeFormat.format(selectedStart)}`;
  const selectedStatus = immediate ? "Comienza en 1 minuto" : "Sesión programada";

  return (
    <fieldset className={styles.schedule} disabled={busy}>
      {!step && <><label htmlFor={dropdownId}>Elige tu fecha</label>
      <div className={styles.selector}>
        <CalendarIcon />
        <div className={styles.selectedSession} aria-hidden="true">
          <strong>{selectedLabel}</strong>
          {!expired && <small>{selectedStatus}</small>}
        </div>
        <ChevronIcon />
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
      </div>
      <p id={dropdownId + "-timezone"} className={styles.localTime}>
        {expired ? "El horario que elegiste ya pasó." : "Horarios en tu hora local"}
      </p>
      {immediate ? (
        <button type="submit" className={styles.enter} disabled={expired}>{busy ? "Abriendo tu sala…" : "Entrar a la sala"}</button>
      ) : (
        <button type="button" className={styles.enter} disabled={expired} onClick={() => setStep(true)}>Continuar</button>
      )}</>}
      {step && <>
        <input type="hidden" name="scheduledSession" value={expired ? "" : selected} />
        <p className={styles.localTime}>Introduce tu WhatsApp para recibir el enlace de la clase.</p>
        <label htmlFor="christmas-phone">Número de WhatsApp</label>
        <div style={{display: "flex", gap: 8, marginBottom: 16}}>
          <select aria-label="Código de país" value={country} onChange={(e) => setCountry(e.target.value)} style={{width: 105, padding: 10, border: "1px solid #ad7b82", borderRadius: 10, background: "white"}}>
            {COUNTRIES.map((item) => <option key={item.id} value={item.id}>{item.flag} {item.code}</option>)}
          </select>
          <input id="christmas-phone" type="tel" autoComplete="tel-national" required minLength={8} value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, "").slice(0,15))} placeholder="Tu número" style={{minWidth: 0, flex: 1, padding: 12, border: "1px solid #ad7b82", borderRadius: 10}} />
          <input type="hidden" name="phone" value={`${COUNTRIES.find((item) => item.id === country)?.code ?? "+52"} ${phone}`} />
        </div>
        <button type="submit" className={styles.enter} disabled={expired}>{busy ? "Abriendo tu sala…" : "Confirmar horario"}</button>
        <button type="button" onClick={() => setStep(false)} style={{display:"block", margin:"14px auto 0", color:"#176749", cursor:"pointer"}}>Cambiar horario</button>
      </>}
    </fieldset>
  );
}
