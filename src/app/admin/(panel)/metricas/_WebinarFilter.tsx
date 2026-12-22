"use client";

import { useEffect, useRef } from "react";

export function WebinarFilter({
  options,
  selected,
  onChange,
}: {
  options: ReadonlyMap<string, string>;
  selected: ReadonlySet<string>;
  onChange: (ids: ReadonlySet<string>) => void;
}) {
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      const filter = details.current;
      if (filter?.open && event.target instanceof Node && !filter.contains(event.target)) {
        filter.open = false;
      }
    }

    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  const selectionLabel =
    selected.size === 0
      ? "Todos os webinars"
      : selected.size === 1
        ? options.get([...selected][0]) ?? "1 webinar selecionado"
        : `${selected.size} webinars selecionados`;

  return (
    <details
      ref={details}
      className="group relative ml-auto max-w-full"
      onKeyDown={(event) => {
        const filter = event.currentTarget;
        if (event.key !== "Escape" || !filter.open) return;
        filter.open = false;
        filter.querySelector("summary")?.focus();
      }}
    >
      <summary className="flex max-w-full cursor-pointer list-none items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-sm text-slate-300 focus-visible:outline-2 focus-visible:outline-[#cbad78] [&::-webkit-details-marker]:hidden">
        <span title={selectionLabel} className="max-w-64 truncate">{selectionLabel}</span>
        <svg aria-hidden="true" viewBox="0 0 12 12" className="h-3 w-3 shrink-0 group-open:rotate-180">
          <path d="m2 4 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </summary>

      <div className="absolute right-0 z-20 mt-2 w-72 max-w-[calc(100vw-4rem)] rounded-xl border border-slate-700 bg-slate-900 shadow-xl shadow-black/40">
        <button
          type="button"
          disabled={selected.size === 0}
          onClick={() => {
            details.current?.querySelector("summary")?.focus();
            onChange(new Set());
          }}
          className="w-full rounded-t-xl border-b border-slate-800 px-3 py-2 text-left text-sm font-medium text-[#e3cfa0] hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-[#cbad78] disabled:text-slate-500 disabled:hover:bg-transparent"
        >
          Limpar seleção
        </button>
        <fieldset className="max-h-72 min-w-0 overflow-y-auto p-1">
          <legend className="sr-only">Webinars incluídos nas métricas</legend>
          {[...options].map(([id, name]) => (
            <label
              key={id}
              className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              <input
                type="checkbox"
                checked={selected.has(id)}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) next.add(id);
                  else next.delete(id);
                  onChange(next);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#cbad78]"
              />
              <span className="min-w-0 break-words">{name}</span>
            </label>
          ))}
        </fieldset>
      </div>
    </details>
  );
}
