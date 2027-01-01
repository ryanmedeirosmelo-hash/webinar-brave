"use client";

import { useEffect, useId, useRef, useState } from "react";

export type Series = { name: string; color: string; values: number[] };
type Props = {
  title: string;
  /** Rótulo de cada posição do eixo horizontal. */
  labels: string[];
  /** Nome da coluna do eixo horizontal na tabela. */
  axis: string;
  series: Series[];
  unit?: "%";
  max?: number;
  marker?: { index: number; label: string };
  area?: boolean;
  /** Barras em vez de linha: contagens isoladas em cada posição. Só a primeira série. */
  bars?: boolean;
};
const H = 260, TOP = 26, BOTTOM = 28, LEFT = 46, RIGHT = 14;

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const base = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 5, 8, 10].map((n) => n * base).find((n) => n >= value && (n / 4) % 1 === 0) ?? 10 * base;
}

export function LineChart({ title, labels, axis, series, unit, max, marker, area, bars }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const [width, setWidth] = useState(720);
  const [at, setAt] = useState<number | null>(null);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const last = labels.length - 1;
  const top = max ?? niceMax(Math.max(...series.flatMap((s) => s.values), 0));
  const x = (i: number) => LEFT + (last > 0 ? (i / last) * (width - LEFT - RIGHT) : (width - LEFT - RIGHT) / 2);
  const y = (v: number) => TOP + (1 - v / top) * (H - TOP - BOTTOM);
  const show = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + (unit ?? "");
  const line = (values: number[]) => values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const room = Math.max(2, Math.floor(width / 90));
  const step = Math.max(1, Math.ceil(last / room));
  const ticks = labels.map((_, i) => i).filter((i) => i % step === 0 && (last - i >= step * 0.6 || i === last));
  if (last > 0 && ticks.at(-1) !== last) ticks.push(last);

  const move = (clientX: number) => {
    const left = box.current!.getBoundingClientRect().left;
    setAt(Math.min(last, Math.max(0, Math.round(((clientX - left - LEFT) / (width - LEFT - RIGHT)) * last))));
  };
  const key = (event: React.KeyboardEvent) => {
    const jump = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
    if (jump) setAt(Math.min(last, Math.max(0, (at ?? (jump > 0 ? -1 : last + 1)) + jump)));
    else if (event.key === "Escape") setAt(null);
    else return;
    event.preventDefault();
  };

  return (
    <figure>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
        <figcaption className="font-semibold text-white">{title}</figcaption>
        {series.length > 1 && <ul className="flex gap-4 text-xs text-slate-300">{series.map((s) => (
          <li key={s.name} className="flex items-center gap-2"><span aria-hidden className="h-0.5 w-4" style={{ background: s.color }} />{s.name}</li>))}</ul>}
      </div>
      <div ref={box} className="relative touch-pan-y">
        <svg width={width} height={H} role="img" tabIndex={0} aria-label={`${title}. Use as setas para ler os valores; a tabela completa está abaixo.`} aria-describedby={tipId}
          className="block max-w-full rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#cbad78]"
          onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}>
          {[0, 1, 2, 3, 4].map((n) => {
            const value = (top / 4) * n;
            return <g key={n}><line x1={LEFT} x2={width - RIGHT} y1={y(value)} y2={y(value)} stroke="#1e293b" />
              <text x={LEFT - 8} y={y(value) + 4} textAnchor="end" fontSize={11} fill="#94a3b8">{show(value)}</text></g>;
          })}
          {ticks.map((i) => <text key={i} x={x(i)} y={H - 8} fontSize={11} fill="#94a3b8" textAnchor={i === 0 && last > 0 ? "start" : i === last && last > 0 ? "end" : "middle"}>{labels[i]}</text>)}
          {marker && <g><line x1={x(marker.index)} x2={x(marker.index)} y1={TOP} y2={H - BOTTOM} stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={x(marker.index) + (marker.index > last / 2 ? -6 : 6)} y={TOP - 10} textAnchor={marker.index > last / 2 ? "end" : "start"} fontSize={12} fill="#cbd5e1">{marker.label}</text></g>}
          {area && last > 0 && <path d={`${line(series[0].values)}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={series[0].color} opacity={0.1} />}
          {bars ? series[0].values.map((v, i) => {
            const w = Math.min(16, Math.max(2, (width - LEFT - RIGHT) / Math.max(last, 1) - 2));
            return v > 0 && <rect key={i} x={x(i) - w / 2} y={y(v)} width={w} height={y(0) - y(v)} rx={Math.min(3, w / 3)} fill={series[0].color} />;
          }) : series.map((s) => last > 0
            ? <path key={s.name} d={line(s.values)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            : <circle key={s.name} cx={x(0)} cy={y(s.values[0] ?? 0)} r={4} fill={s.color} stroke="#0b1220" strokeWidth={2} />)}
          {at !== null && <g><line x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} stroke="#64748b" />
            {series.map((s) => <circle key={s.name} cx={x(at)} cy={y(s.values[at])} r={4.5} fill={s.color} stroke="#0b1220" strokeWidth={2} />)}</g>}
        </svg>
        <div id={tipId} role="status" hidden={at === null} className="pointer-events-none absolute top-7 z-10 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-400 shadow-xl"
          style={at === null ? undefined : x(at) > width / 2 ? { right: width - x(at) + 10 } : { left: x(at) + 10 }}>
          {at !== null && <>{labels[at]}{series.map((s) => <div key={s.name} className="mt-1 flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-3" style={{ background: s.color }} /><strong className="text-sm text-white">{show(s.values[at])}</strong>{s.name}</div>)}</>}
        </div>
      </div>
      <details className="mt-3 text-xs text-slate-400"><summary className="cursor-pointer">Ver tabela</summary>
        <div className="mt-2 max-h-72 overflow-auto"><table className="w-full text-left"><thead><tr><th className="py-1 font-medium">{axis}</th>{series.map((s) => <th key={s.name} className="text-right font-medium">{s.name}</th>)}</tr></thead>
          <tbody>{labels.map((l, i) => <tr key={i} className="border-t border-slate-800 text-slate-300"><td className="py-1">{l}</td>{series.map((s) => <td key={s.name} className="text-right tabular-nums">{show(s.values[i])}</td>)}</tr>)}</tbody></table></div>
      </details>
    </figure>
  );
}
