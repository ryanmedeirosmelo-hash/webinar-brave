"use client";

import Link from "next/link";
import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { archiveWebinar, deleteWebinarPermanently, duplicateWebinar, restoreWebinar } from "@/app/admin/actions";
import { ConfirmDialog } from "@/components/ConfirmAction";
import { Icon } from "@/components/Icon";
import { SubmitButton } from "@/components/SubmitButton";

type Target = { id: string; name: string; slug: string };
type Confirmation = Target & { step: "archive" | "archiveBeforeDelete" | "delete" };
const ConfirmContext = createContext<((value: Confirmation) => void) | null>(null);

// A linha sai da lista ao arquivar. O diálogo precisa sobreviver à troca de seção.
export function WebinarActionsProvider({ children }: { children: ReactNode }) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const close = () => setConfirmation(null);
  const deleting = confirmation?.step === "delete";
  const preparing = confirmation?.step === "archiveBeforeDelete";

  return (
    <ConfirmContext.Provider value={setConfirmation}>
      {children}
      {confirmation && (
        <ConfirmDialog
          key={confirmation.step}
          action={deleting ? deleteWebinarPermanently : archiveWebinar}
          fields={{ id: confirmation.id, fromList: "1" }}
          confirmText={confirmation.slug}
          title={deleting ? "Excluir definitivamente?" : preparing ? "Arquivar antes de excluir?" : "Arquivar webinar?"}
          description={
            <>
              <p className="wrap-anywhere font-medium text-white">{confirmation.name}</p>
              {deleting ? (
                <p className="text-red-300">
                  O webinar, as inscrições, as métricas e os cliques serão apagados para sempre.
                  Esta ação não pode ser desfeita.
                </p>
              ) : (
                <>
                  <p>O webinar sai do ar e os links públicos deixam de abrir. Os dados ficam salvos em Arquivados.</p>
                  {preparing && <p>Na próxima etapa, confirme a exclusão ou cancele para manter o webinar arquivado.</p>}
                </>
              )}
            </>
          }
          confirmLabel={deleting ? "Excluir para sempre" : preparing ? "Arquivar e continuar" : "Arquivar webinar"}
          onClose={close}
          onSuccess={preparing ? () => setConfirmation({ ...confirmation, step: "delete" }) : close}
        />
      )}
    </ConfirmContext.Provider>
  );
}

const item = "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-slate-800 focus-visible:bg-slate-800 focus-visible:outline-2 focus-visible:outline-[#cbad78]";

export function WebinarActions({ status, ...target }: Target & { status: string }) {
  const archived = status === "archived";
  const confirm = useContext(ConfirmContext);
  const menuId = useId();
  const menu = useRef<HTMLDivElement>(null);
  if (!confirm) throw new Error("WebinarActions requer WebinarActionsProvider");

  return (
    <>
      <button
        type="button"
        aria-label={`Ações de ${target.name}`}
        title="Ações do webinar"
        popoverTarget={menuId}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const below = window.innerHeight - rect.bottom;
          const above = below < 264 && rect.top > below;
          const style = menu.current!.style;
          style.right = `${document.documentElement.clientWidth - rect.right}px`;
          style.top = `${window.scrollY + (above ? rect.top - 6 : rect.bottom + 6)}px`;
          style.transform = above ? "translateY(-100%)" : "";
          style.maxHeight = `${Math.max(0, (above ? rect.top : below) - 16)}px`;
        }}
        className="grid size-10 shrink-0 place-items-center rounded-lg border border-slate-700/70 text-slate-300 transition hover:border-[#cbad78]/70 hover:bg-[#cbad78]/10 hover:text-[#e3cfa0] focus-visible:outline-2 focus-visible:outline-[#cbad78]"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="10" r="1.7" />
          <circle cx="10" cy="10" r="1.7" />
          <circle cx="16" cy="10" r="1.7" />
        </svg>
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        className="absolute inset-auto m-0 w-max max-w-[calc(100vw-4rem)] min-w-48 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-slate-200 shadow-xl shadow-black/40"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a, button")) event.currentTarget.hidePopover();
        }}
      >
        {status === "active" && (
          <Link href={`/${target.slug}`} target="_blank" className={item}>
            <Icon name="globe" size={16} /> Abrir webinar
          </Link>
        )}
        {!archived && status !== "active" && (
          <button type="button" disabled className={`${item} text-slate-500`}>
            <Icon name="globe" size={16} />
            <span>Abrir webinar<small className="block text-xs">Publique primeiro</small></span>
          </button>
        )}
        <Link href={`/admin/webinars/${target.id}`} className={item}>
          <Icon name="edit" size={16} /> Editar
        </Link>
        <form action={duplicateWebinar}>
          <input type="hidden" name="id" value={target.id} />
          <SubmitButton className={item} pendingLabel="Duplicando…">
            <Icon name="copy" size={16} /> Duplicar
          </SubmitButton>
        </form>
        <hr className="my-1 border-slate-700/80" />
        {archived ? (
          <form action={restoreWebinar}>
            <input type="hidden" name="id" value={target.id} />
            <SubmitButton className={item} pendingLabel="Restaurando…">
              <Icon name="archive" size={16} /> Restaurar como rascunho
            </SubmitButton>
          </form>
        ) : (
          <button type="button" className={item} onClick={() => confirm({ ...target, step: "archive" })}>
            <Icon name="archive" size={16} /> Arquivar
          </button>
        )}
        <button
          type="button"
          className={`${item} text-red-300 hover:bg-red-500/10`}
          onClick={() => confirm({ ...target, step: archived ? "delete" : "archiveBeforeDelete" })}
        >
          <Icon name="trash" size={16} /> Excluir
        </button>
      </div>
    </>
  );
}
