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
  language,
  detectedCountry,
  initialNow,
  now,
  busy,
}: {
  times: string[];
  timezone: string;
  detectedTimezone?: string;
  language: string;
  detectedCountry?: string | null;
  initialNow: number;
  now: number;
  busy: boolean;
}) {
  const pt = /^pt(?:-|$)/i.test(language);
  const dropdownId = useId();
  const [step, setStep] = useState(false);
  const [country, setCountry] = useState(() =>
    detectedCountry && COUNTRIES.some((item) => item.id === detectedCountry) ? detectedCountry : pt ? "br" : "mx"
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
    () => new Intl.DateTimeFormat(pt ? "pt-BR" : "es", { weekday: "short", day: "numeric", month: "short", timeZone: localTimezone }),
    [localTimezone, pt],
  );
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(pt ? "pt-BR" : "es", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: localTimezone }),
    [localTimezone, pt],
  );
  const selectedSlot = slots.find(({ startMs }) => String(startMs) === selected);
  const immediate = selected === "immediate";
  const expired = !immediate && !selectedSlot;
  const current = now || initialNow;
  const selectedStart = selectedSlot?.startMs ?? current + 27_000;
  const isToday = zonedParts(selectedStart, localTimezone).date === zonedParts(current, localTimezone).date;
  const selectedLabel = expired
    ? (pt ? "Escolha outro horário" : "Elige otro horario")
    : `${isToday ? (pt ? "Hoje" : "Hoy") : dateFormat.format(selectedStart)} ${pt ? "às" : "a las"} ${timeFormat.format(selectedStart)}`;
  const selectedStatus = immediate ? (pt ? "Começa em instantes" : "Comienza en 1 minuto") : (pt ? "Sessão programada" : "Sesión programada");

  return (
    <fieldset className={styles.schedule} disabled={busy}>
      {!step && <><label htmlFor={dropdownId}>{pt ? "Escolha sua data" : "Elige tu fecha"}</label>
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
          {expired && <option value="" disabled>{pt ? "Escolha outro horário" : "Elige otro horario"}</option>}
          <option value="immediate">{pt ? "Começa em instantes" : "Empieza en 1 minuto"}</option>
          {slots.map(({ startMs }) => (
            <option key={startMs} value={startMs}>
              {dateFormat.format(startMs)} · {timeFormat.format(startMs)}
            </option>
          ))}
        </select>
      </div>
      <p id={dropdownId + "-timezone"} className={styles.localTime}>
        {expired ? (pt ? "O horário escolhido já passou." : "El horario que elegiste ya pasó.") : (pt ? "Horários no seu fuso local" : "Horarios en tu hora local")}
      </p>
      {immediate ? (
        <button type="submit" className={styles.enter} disabled={expired}>{busy ? (pt ? "Abrindo sua sala…" : "Abriendo tu sala…") : (pt ? "Entrar na sala" : "Entrar a la sala")}</button>
      ) : (
        <button type="button" className={styles.enter} disabled={expired} onClick={() => setStep(true)}>Continuar</button>
      )}</>}
      {step && <>
        <input type="hidden" name="scheduledSession" value={expired ? "" : selected} />
        <p className={styles.localTime}>{pt ? "Informe seu WhatsApp para receber o link da aula." : "Introduce tu WhatsApp para recibir el enlace de la clase."}</p>
        <label htmlFor="christmas-phone">{pt ? "Número de WhatsApp" : "Número de WhatsApp"}</label>
        <div style={{display: "flex", gap: 8, marginBottom: 16}}>
          <select aria-label={pt ? "Código do país" : "Código de país"} value={country} onChange={(e) => setCountry(e.target.value)} style={{width: 105, padding: 10, border: "1px solid #ad7b82", borderRadius: 10, background: "white"}}>
            {COUNTRIES.map((item) => <option key={item.id} value={item.id}>{item.flag} {item.code}</option>)}
          </select>
          <input id="christmas-phone" type="tel" autoComplete="tel-national" required minLength={8} value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, "").slice(0,15))} placeholder={pt ? "Seu número" : "Tu número"} style={{minWidth: 0, flex: 1, padding: 12, border: "1px solid #ad7b82", borderRadius: 10}} />
          <input type="hidden" name="phone" value={`${COUNTRIES.find((item) => item.id === country)?.code ?? "+52"} ${phone}`} />
        </div>
        <button type="submit" className={styles.enter} disabled={expired}>{busy ? (pt ? "Abrindo sua sala…" : "Abriendo tu sala…") : (pt ? "Confirmar horário" : "Confirmar horario")}</button>
        <button type="button" onClick={() => setStep(false)} style={{display:"block", margin:"14px auto 0", color:"#176749", cursor:"pointer"}}>{pt ? "Alterar horário" : "Cambiar horario"}</button>
      </>}
    </fieldset>
  );
}
