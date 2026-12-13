"use client";

import { useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { saveOffer, type OfferSaveState } from "@/app/admin/actions";
import { OFFER_FORM_ID, saveBtn } from "../_steps";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function OfferForm({
  webinarId,
  children,
  preview,
}: {
  webinarId: string;
  children: ReactNode;
  preview: ReactNode;
}) {
  const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const [state, setState] = useState<OfferSaveState>();
  const [pending, startTransition] = useTransition();
  const saved = state && "saved" in state;

  useEffect(() => {
    if (saved) window.location.assign(`/admin/webinars/${webinarId}/chat`);
  }, [saved, webinarId]);

  return (
    <form
      id={OFFER_FORM_ID}
      method="post"
      onSubmit={(event) => {
        // Keep unsaved input values when the action returns a recoverable error.
        event.preventDefault();
        if (pending || saved) return;
        const data = new FormData(event.currentTarget);
        startTransition(async () => {
          try {
            setState(await saveOffer(data));
          } catch (error) {
            console.error("Falha ao enviar o formulário da oferta", error);
            setState({ error: "Não foi possível confirmar o salvamento da oferta. Tente de novo." });
          }
        });
      }}
      aria-busy={pending || undefined}
      className="grid lg:grid-cols-[1fr_360px] gap-6 items-start"
    >
      <input type="hidden" name="webinar_id" value={webinarId} />
      <div className="space-y-4">
        {children}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {state && "error" in state && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
          <button type="submit" disabled={!ready || pending || saved} className={`${saveBtn} disabled:opacity-70`}>
            {pending ? "Salvando…" : saved ? "Oferta salva. Abrindo o chat…" : "Salvar e continuar ›"}
          </button>
        </div>
      </div>
      {preview}
    </form>
  );
}
