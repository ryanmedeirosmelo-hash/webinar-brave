"use client";

import { useEffect, useState } from "react";
import { liveNow } from "../../actions";

export function LiveNow({ id, initial }: { id: string; initial: number | null }) {
  const [live, setLive] = useState(initial);
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      setLive(await liveNow(id).catch(() => null));
    }, 15_000);
    return () => clearInterval(timer);
  }, [id]);
  return (
    <p className="flex items-center gap-2 text-sm text-slate-300">
      <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "bg-emerald-400" : "bg-slate-600"}`} />
      {live === null ? "Ao vivo indisponível" : `${live.toLocaleString("pt-BR")} assistindo agora`}
    </p>
  );
}
