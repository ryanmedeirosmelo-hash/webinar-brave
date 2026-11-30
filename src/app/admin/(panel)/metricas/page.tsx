import { getAllLives } from "@/app/admin/actions";
import { MetricsReport } from "./_MetricsReport";
import { metricsWindowStart } from "@/lib/metrics-window";

export const dynamic = "force-dynamic";

export default async function MetricasPage() {
  // Mesmo período padrão da tela (30 dias); períodos maiores são buscados lá.
  // eslint-disable-next-line react-hooks/purity -- página dinâmica: "agora" é o da requisição
  const since = metricsWindowStart("30", "", Date.now());
  const lives = await getAllLives(new Date(since).toISOString());
  return (
    <div className="flex min-h-dvh flex-col gap-5 p-8 pb-8">
      <div className="shrink-0">
        <h1 className="text-2xl font-bold text-white tracking-tight">Métricas</h1>
        <p className="text-sm text-slate-500 mt-1">
          Cada live realizada (dia/horário) com seus números reais.
        </p>
      </div>
      <MetricsReport lives={lives} loadedSince={since} />
    </div>
  );
}
