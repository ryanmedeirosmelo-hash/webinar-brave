"use client";

import { startTransition, useActionState, useEffect, type ReactNode } from "react";
import { saveOffer } from "@/app/admin/actions";
import { OFFER_FORM_ID, saveBtn } from "../_steps";

export function OfferForm({
  webinarId,
  children,
  preview,
}: {
  webinarId: string;
  children: ReactNode;
  preview: ReactNode;
}) {
  const [state, save, pending] = useActionState(saveOffer, undefined);
  const saved = state && "saved" in state;

  useEffect(() => {
    if (saved) window.location.assign(`/admin/webinars/${webinarId}/chat`);
  }, [saved, webinarId]);

  return (
    <form
      id={OFFER_FORM_ID}
      action={save}
      onSubmit={(event) => {
        // Keep unsaved input values when the action returns a recoverable error.
        event.preventDefault();
        if (pending || saved) return;
        const data = new FormData(event.currentTarget);
        startTransition(() => save(data));
      }}
      aria-busy={pending || undefined}
      className="grid lg:grid-cols-[1fr_360px] gap-6 items-start"
    >
      <input type="hidden" name="webinar_id" value={webinarId} />
      <div className="space-y-4">
        {children}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {state && "error" in state && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
          <button type="submit" disabled={pending || saved} className={`${saveBtn} disabled:opacity-70`}>
            {pending ? "Salvando…" : saved ? "Oferta salva. Abrindo o chat…" : "Salvar e continuar ›"}
          </button>
        </div>
      </div>
      {preview}
    </form>
  );
}
