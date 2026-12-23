"use client";

import { useActionState, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { DangerActionState } from "@/app/admin/actions";

type Props = {
  /** Ação de servidor no formato do `useActionState`. */
  action: (state: DangerActionState, formData: FormData) => Promise<DangerActionState>;
  /** Campos ocultos enviados junto (id do webinar etc.). */
  fields: Record<string, string>;
  /** Conteúdo do botão que abre o modal. */
  trigger: ReactNode;
  triggerClassName: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Quando definido, a pessoa precisa digitar exatamente este texto. */
  confirmText?: string;
};

/**
 * Botão de ação destrutiva com confirmação em modal. Para as ações mais
 * graves, exige digitar um texto (o slug do webinar) — o mesmo texto é
 * conferido de novo no servidor.
 */
export function ConfirmAction({ trigger, triggerClassName, ...props }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={triggerClassName}>
        {trigger}
      </button>
      {open && <ConfirmDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ConfirmDialog({
  action,
  fields,
  title,
  description,
  confirmLabel,
  confirmText,
  onClose,
  onSuccess = onClose,
}: Omit<Props, "trigger" | "triggerClassName"> & { onClose: () => void; onSuccess?: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const [state, formAction, pending] = useActionState(action, undefined);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    if (state?.ok) onSuccess();
  }, [state, onSuccess]);

  const canConfirm = !pending && (!confirmText || typed.trim() === confirmText);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-[min(92vw,440px)] rounded-2xl border border-slate-700 bg-slate-900 p-0 text-slate-200 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <form action={formAction} className="space-y-4 p-6">
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}

        <h2 id={titleId} className="text-lg font-semibold text-white">
          {title}
        </h2>
        <div className="space-y-2 text-sm leading-relaxed text-slate-400">{description}</div>

        {confirmText && (
          <div>
            <label htmlFor={inputId} className="mb-1.5 block text-sm text-slate-300">
              Digite <code className="break-all rounded bg-slate-800 px-1.5 py-0.5 text-[#e3cfa0]">{confirmText}</code> para confirmar
            </label>
            <input
              id={inputId}
              name="confirmation"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-base text-white outline-none focus:border-red-400"
            />
          </div>
        )}

        {state?.error && (
          <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-300">
            {state.error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canConfirm}
            className="rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending ? "Aguarde…" : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
