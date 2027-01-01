"use client";

import { useState, useSyncExternalStore } from "react";
import { secondary } from "../_ui";

const subscribe = () => () => {};

export function EmbedCode({ id, aspect, origin, domains }: { id: string; aspect: number; origin: string | null; domains: string[] }) {
  const [copied, setCopied] = useState(false);
  const here = useSyncExternalStore(subscribe, () => location.origin, () => "");
  const code = `<vsl-player id="vsl-${id}" style="display:block;width:100%;aspect-ratio:${Number(aspect.toFixed(4))};background:#000"></vsl-player>
<script src="${origin ?? here}/vsl/player.js" async></script>`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copie o código:", code);
    }
  }
  return <>
    <p className="mt-2 text-sm text-slate-400">Cole em um bloco de HTML, no ponto da página onde o vídeo deve aparecer.</p>
    {domains.length === 0 && <p role="status" className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">O vídeo ainda não toca em nenhum site. Cadastre o domínio da sua página em Configuração, abaixo.</p>}
    <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs leading-6 text-slate-300"><code>{code}</code></pre>
    <button type="button" onClick={copy} className={`${secondary} mt-3`}>{copied ? "Código copiado" : "Copiar código"}</button>
  </>;
}
