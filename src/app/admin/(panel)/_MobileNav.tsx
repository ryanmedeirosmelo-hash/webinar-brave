"use client";

import { useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SidebarNav } from "./_SidebarNav";

/**
 * Topo do painel no celular. A barra lateral empilhada ocupava a primeira tela
 * inteira — para ver a live pelo celular era preciso rolar até passar do menu.
 * Aqui o menu fica recolhido atrás de um botão.
 */
export function MobileNav({ brand, footer }: { brand: ReactNode; footer: ReactNode }) {
  const pathname = usePathname() ?? "";
  // O menu fica aberto só na página em que foi aberto: navegar fecha sozinho.
  // (Fechar no clique desmontava o formulário de "Sair" antes do envio.)
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur md:hidden">
      <div className="flex h-14 items-center justify-between px-4">
        <div className="flex items-center gap-2">{brand}</div>
        <button
          type="button"
          onClick={() => setOpenOn(open ? null : pathname)}
          aria-expanded={open}
          aria-controls="admin-mobile-menu"
          className="grid h-10 w-10 place-items-center rounded-lg border border-slate-800 text-slate-300"
        >
          <span className="sr-only">{open ? "Fechar menu" : "Abrir menu"}</span>
          <svg viewBox="0 0 24 24" aria-hidden className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>
      {open && (
        <div id="admin-mobile-menu" className="space-y-4 px-4 pb-5">
          <SidebarNav />
          {footer}
        </div>
      )}
    </header>
  );
}
