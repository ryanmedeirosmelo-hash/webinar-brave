import Link from "next/link";

export const input = "w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#cbad78]";
export const primary = "rounded-lg bg-[#cbad78] px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-[#dcc28f] disabled:cursor-not-allowed disabled:opacity-40";
export const secondary = "rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-200 hover:border-slate-500 disabled:opacity-40";
export const card = "rounded-xl border border-slate-800 bg-slate-900/50 p-5 md:p-6";

export const STATUS: Record<string, { label: string; tone: string }> = {
  empty: { label: "Sem vídeo", tone: "bg-slate-800 text-slate-300" },
  uploading: { label: "Envio incompleto", tone: "bg-amber-500/10 text-amber-300" },
  processing: { label: "Processando", tone: "bg-amber-500/10 text-amber-300" },
  ready: { label: "No ar", tone: "bg-emerald-500/10 text-emerald-300" },
  failed: { label: "Falhou", tone: "bg-red-500/10 text-red-300" },
};
export const Status = ({ value }: { value: string }) => (
  <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs ${STATUS[value]?.tone}`}>{STATUS[value]?.label ?? value}</span>
);

export const count = (n: number) => n.toLocaleString("pt-BR");
export const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export function VslHeader({ id, name, status, tab }: { id: string; name: string; status: string; tab: "config" | "analytics" }) {
  const tabs = [["config", "Configurar", `/admin/vsl/${id}`], ["analytics", "Analytics", `/admin/vsl/${id}/analytics`]] as const;
  return (
    <header>
      <Link href="/admin/vsl" className="text-sm text-slate-400 hover:text-white">← VSLs</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 break-words text-2xl font-bold text-white">{name}</h1><Status value={status} />
      </div>
      <nav aria-label="Seções da VSL" className="mt-5 flex gap-6 border-b border-slate-800 text-sm">
        {tabs.map(([key, label, href]) => (
          <Link key={key} href={href} aria-current={tab === key ? "page" : undefined}
            className={`-mb-px border-b-2 pb-3 ${tab === key ? "border-[#cbad78] text-white" : "border-transparent text-slate-400 hover:text-white"}`}>{label}</Link>
        ))}
      </nav>
    </header>
  );
}
export const Unavailable = () => (
  <div role="alert" className="mt-7 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
    Não foi possível carregar as VSLs. Verifique a conexão e se a migração 20270101155116_vsl foi aplicada ao banco.
  </div>
);
