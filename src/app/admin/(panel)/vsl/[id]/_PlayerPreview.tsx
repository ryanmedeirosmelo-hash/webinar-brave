"use client";

import { createElement } from "react";

/** Prévia real do player. `data-preview` deixa estas visualizações fora dos números. */
export function PlayerPreview({ id, version, aspect }: { id: string; version: string; aspect: number }) {
  return (
    <div className="mb-5">
      <div className="mx-auto overflow-hidden rounded-lg" style={{ maxWidth: `min(100%, ${Math.round(440 * aspect)}px)` }}>
        {createElement("vsl-player", { key: version, id: `vsl-${id}`, "data-preview": "", style: { aspectRatio: aspect } })}
      </div>
      <p className="mt-3 text-center text-xs text-slate-400">Prévia com a configuração salva. Assistir aqui não conta nas métricas.</p>
      <script src="/vsl/player.js" async />
    </div>
  );
}
