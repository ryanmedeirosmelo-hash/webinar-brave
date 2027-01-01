"use client";

import { useState } from "react";
import { formatClock, MAX_BUTTONS, type VslSettings } from "@/lib/vsl/settings";
import { paramTaken } from "@/vsl-player/checkout";
import { input, secondary } from "../_ui";

const label = "block text-sm text-slate-300";
const hint = "mt-2 block text-xs leading-5 text-slate-400";
const check = "flex min-h-9 items-center gap-2 text-sm text-slate-300";
const swatch = "h-10 w-14 rounded border border-slate-700 bg-slate-950";

type When = { usePitch: boolean; clock: string };
type Button = When & { key: number; text: string; url: string; place: "below" | "inside"; color: string; textColor: string; pulse: boolean; newTab: boolean; keep: boolean };

const when = (at: number | "pitch"): When => ({ usePitch: at === "pitch", clock: at === "pitch" ? "" : formatClock(at) });
const moment = ({ usePitch, clock }: When) => (usePitch ? "pitch" : clock);

function taken(url: string, param: string): boolean {
  try { return paramTaken(url.trim(), param); } catch { return false; }
}

function Moment({ value, onChange }: { value: When; onChange: (next: Partial<When>) => void }) {
  return (
    <div className={label}>Quando aparece
      <div className="mt-2 flex gap-2">
        <select aria-label="Quando aparece" value={value.usePitch ? "pitch" : "clock"} onChange={(e) => onChange({ usePitch: e.target.value === "pitch" })} className={input}>
          <option value="pitch">No pitch</option><option value="clock">Em outro momento</option></select>
        {!value.usePitch && <input aria-label="Minutos e segundos" value={value.clock} placeholder="12:30" onChange={(e) => onChange({ clock: e.target.value })} className={`${input} !w-28 shrink-0`} />}
      </div>
    </div>
  );
}

/** Botões e conteúdo oculto. Seguem no formulário como um único JSON. */
export function OfferFields({ initial, param }: { initial: VslSettings; param: string }) {
  const [buttons, setButtons] = useState<Button[]>(() => initial.buttons.map((b, key) => ({ ...b, key, ...when(b.at) })));
  const [selector, setSelector] = useState(initial.reveal?.selector ?? "");
  const [revealAt, setRevealAt] = useState<When>(when(initial.reveal?.at ?? "pitch"));
  const [revealKeep, setRevealKeep] = useState(initial.reveal?.keep ?? true);

  const change = (key: number, next: Partial<Button>) => setButtons((all) => all.map((b) => (b.key === key ? { ...b, ...next } : b)));
  const add = () => setButtons((all) => [...all, {
    key: Math.max(-1, ...all.map((b) => b.key)) + 1, text: "", url: "", place: "below", color: "#15803D", textColor: "#FFFFFF",
    pulse: false, newTab: false, keep: true, usePitch: true, clock: "",
  }]);
  const offer = JSON.stringify({
    buttons: buttons.map((b) => ({
      text: b.text, url: b.url, place: b.place, color: b.color, textColor: b.textColor, pulse: b.pulse, newTab: b.newTab, keep: b.keep, at: moment(b),
    })),
    reveal: selector.trim() ? { selector, at: moment(revealAt), keep: revealKeep } : null,
  });

  return (
    <fieldset className="space-y-4">
      <legend className="mb-3 font-semibold text-white">Botões de compra</legend>
      <input type="hidden" name="offer" value={offer} />
      {!buttons.length && <p className="text-sm text-slate-400">Nenhum botão. Links da página para pay.hotmart.com já contam como clique.</p>}
      {buttons.map((b, i) => (
        <div key={b.key} role="group" aria-label={`Botão ${i + 1}`} className="space-y-4 rounded-lg border border-slate-800 p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-white">Botão {i + 1}</p>
            <button type="button" onClick={() => setButtons((all) => all.filter((x) => x.key !== b.key))} className="rounded-lg px-3 py-2 text-sm text-red-300 hover:bg-red-500/10">Remover</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Texto<input value={b.text} maxLength={80} placeholder="Quero garantir minha vaga" onChange={(e) => change(b.key, { text: e.target.value })} className={`${input} mt-2`} /></label>
            <label className={label}>Link<input value={b.url} inputMode="url" spellCheck={false} placeholder="https://pay.hotmart.com/…" onChange={(e) => change(b.key, { url: e.target.value })} className={`${input} mt-2`} /></label>
            <label className={label}>Posição<select value={b.place} onChange={(e) => change(b.key, { place: e.target.value as Button["place"] })} className={`${input} mt-2`}>
              <option value="below">Abaixo do vídeo</option><option value="inside">Dentro do vídeo</option></select></label>
            <Moment value={b} onChange={(next) => change(b.key, next)} />
          </div>
          {taken(b.url, param) && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">Este link já usa o parâmetro {param}. O clique conta, mas a venda não será ligada à VSL. Tire o {param} do link.</p>}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <label className="flex items-center gap-3 text-sm text-slate-300">Cor do fundo<input type="color" value={b.color} onChange={(e) => change(b.key, { color: e.target.value })} className={swatch} /></label>
            <label className="flex items-center gap-3 text-sm text-slate-300">Cor do texto<input type="color" value={b.textColor} onChange={(e) => change(b.key, { textColor: e.target.value })} className={swatch} /></label>
            <span aria-hidden className="max-w-full truncate rounded-lg px-4 py-2 text-sm font-bold" style={{ background: b.color, color: b.textColor }}>{b.text || "Texto do botão"}</span>
          </div>
          <div className="grid gap-x-5 sm:grid-cols-3">
            <label className={check}><input type="checkbox" checked={b.pulse} onChange={(e) => change(b.key, { pulse: e.target.checked })} /> Pulsar</label>
            <label className={check}><input type="checkbox" checked={b.newTab} onChange={(e) => change(b.key, { newTab: e.target.checked })} /> Abrir em nova aba</label>
            <label className={check}><input type="checkbox" checked={b.keep} onChange={(e) => change(b.key, { keep: e.target.checked })} /> Manter em próximas visitas</label>
          </div>
        </div>
      ))}
      {buttons.length < MAX_BUTTONS && <button type="button" onClick={add} className={secondary}>Adicionar botão</button>}
      <div className="grid gap-4 pt-2 sm:grid-cols-2">
        <label className={label}>Conteúdo oculto da página
          <input value={selector} maxLength={200} spellCheck={false} placeholder=".oferta" onChange={(e) => setSelector(e.target.value)} className={`${input} mt-2 font-mono`} />
          <span className={hint}>Classe ou ID do trecho que só aparece na hora da oferta, como preço e garantia. Na página, deixe esse trecho com display: none.</span>
        </label>
        {selector.trim() && <div><Moment value={revealAt} onChange={(next) => setRevealAt((old) => ({ ...old, ...next }))} />
          <label className={`${check} mt-2`}><input type="checkbox" checked={revealKeep} onChange={(e) => setRevealKeep(e.target.checked)} /> Manter em próximas visitas</label></div>}
      </div>
    </fieldset>
  );
}
