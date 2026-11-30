"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * Botão de envio que mostra o andamento enquanto a ação do servidor roda.
 * Sem isso o painel parecia travado ao salvar — e um segundo clique enviava
 * o formulário de novo.
 */
export function SubmitButton({
  children,
  pendingLabel = "Salvando…",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { pendingLabel?: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      {...props}
      disabled={pending || props.disabled}
      aria-busy={pending || undefined}
      className={`${props.className ?? ""} disabled:cursor-wait disabled:opacity-70`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
