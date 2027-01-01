"use client";

import { useActionState } from "react";
import { createVsl, type VslActionState } from "./actions";
import { input, primary } from "./_ui";

export function CreateForm() {
  const [state, action, pending] = useActionState(createVsl, {} as VslActionState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 basis-60 text-sm text-slate-300">Nome da nova VSL
        <input name="name" required maxLength={128} placeholder="Ex.: Mentoria, versão 1" className={`${input} mt-2`} />
      </label>
      <button disabled={pending} className={primary}>{pending ? "Criando…" : "Criar VSL"}</button>
      {state.error && <p role="alert" className="w-full text-sm text-red-300">{state.error}</p>}
    </form>
  );
}
