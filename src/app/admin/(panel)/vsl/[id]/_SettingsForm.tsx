"use client";

import { useActionState, useState, type FormEvent, startTransition } from "react";
import { formatClock, type VslSettings } from "@/lib/vsl/settings";
import { saveVsl, type VslActionState } from "../actions";
import { input, primary } from "../_ui";
import { OfferFields } from "./_OfferFields";

const CONTROLS = [["play", "Pausar"], ["progress", "Barra de progresso"], ["time", "Tempo"], ["volume", "Som"], ["speed", "Velocidade"], ["fullscreen", "Tela cheia"]] as const;
const label = "block text-sm text-slate-300";
const hint = "mt-2 block text-xs leading-5 text-slate-400";
const check = "flex min-h-9 items-center gap-2 text-sm text-slate-300";

export function SettingsForm({ id, name, pitch, domains, settings, param }: {
  id: string; name: string; pitch: number; domains: string[]; settings: VslSettings; param: string;
}) {
  const [state, action, pending] = useActionState(saveVsl, {} as VslActionState);
  const [autoplay, setAutoplay] = useState(settings.autoplay);
  const [color, setColor] = useState(settings.color);
  // Envio manual: com `action`, o React limparia os campos após um erro de validação.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  };
  return (
    <form onSubmit={submit} className="space-y-7">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-5 sm:grid-cols-2">
        <label className={label}>Nome<input name="name" required maxLength={128} defaultValue={name} className={`${input} mt-2`} /></label>
        <label className={label}>Momento do pitch
          <input name="pitch" defaultValue={pitch ? formatClock(pitch) : ""} placeholder="12:30" className={`${input} mt-2`} />
          <span className={hint}>Minutos:segundos em que a oferta começa. Serve para medir quantos chegam até ela.</span>
        </label>
      </div>
      <label className={label}>Domínios permitidos
        <textarea name="domains" rows={3} defaultValue={domains.join("\n")} placeholder={"seusite.com.br\n*.seusite.com.br"} spellCheck={false} className={`${input} mt-2 font-mono`} />
        <span className={hint}>Um por linha. O vídeo só toca nesses sites. Use *.seusite.com.br para todos os subdomínios.</span>
      </label>
      <fieldset className="space-y-4">
        <legend className="mb-3 font-semibold text-white">Início do vídeo</legend>
        <label className={check}><input type="checkbox" name="autoplay" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} /> Começar sozinho, sem som, com um convite para ouvir</label>
        <div hidden={!autoplay} className="grid gap-5 sm:grid-cols-3">
          <label className={label}>Título do convite<input name="inviteTitle" maxLength={80} defaultValue={settings.inviteTitle} className={`${input} mt-2`} /></label>
          <label className={label}>Texto de apoio<input name="inviteSubtitle" maxLength={80} defaultValue={settings.inviteSubtitle} className={`${input} mt-2`} /></label>
          <label className={label}>Posição<select name="invitePosition" defaultValue={settings.invitePosition} className={`${input} mt-2`}>
            <option value="center">Centro</option><option value="top">Topo</option><option value="bottom">Base</option></select></label>
        </div>
        <label className={check}><input type="checkbox" name="resume" defaultChecked={settings.resume} /> Quem volta pode continuar de onde parou</label>
      </fieldset>
      <OfferFields initial={settings} param={param} />
      <fieldset>
        <legend className="mb-3 font-semibold text-white">Aparência</legend>
        <label className="flex items-center gap-3 text-sm text-slate-300">Cor do player
          <input type="color" name="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-14 rounded border border-slate-700 bg-slate-950" /><span className="font-mono text-xs text-slate-400">{color.toUpperCase()}</span></label>
        <p className="mb-1 mt-5 text-sm text-slate-300">Controles visíveis</p>
        <div className="grid gap-x-5 sm:grid-cols-3">{CONTROLS.map(([key, text]) => (
          <label key={key} className={check}><input type="checkbox" name={`c_${key}`} defaultChecked={settings.controls[key]} /> {text}</label>))}</div>
        <p className={hint}>A barra de progresso deixa o visitante pular direto para a oferta e mostra a duração. Por isso vem desligada.</p>
      </fieldset>
      <div className="flex flex-wrap items-center gap-4">
        <button disabled={pending} className={primary}>{pending ? "Salvando…" : "Salvar alterações"}</button>
        {state.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
        {state.success && <p role="status" className="text-sm text-emerald-300">{state.success}</p>}
      </div>
    </form>
  );
}
