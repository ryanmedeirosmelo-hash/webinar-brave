import Link from "next/link";
import { requireAdmin } from "@/lib/admin-auth";
import { ESTUDIO_TABLE, studioEnabled, studioPublicEnabled } from "@/lib/estudio";
import { supabaseAdmin } from "@/lib/supabase/server";
import { LiveStudio, type LiveJob } from "./studio";

export default async function StudioPage({ searchParams }: {
  searchParams: Promise<{ status?: string; audience?: string; size?: string; page?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const size = [5, 10, 20].includes(Number(params.size)) ? Number(params.size) : 5;
  const page = Math.max(1, Math.min(100000, Math.floor(Number(params.page)) || 1));
  const status = ["scheduled", "running", "attention", "finished", "failed", "cancelled"].includes(params.status ?? "") ? params.status! : "";
  const audience = ["public", "practice"].includes(params.audience ?? "") ? params.audience! : "";
  const enabled = studioEnabled();
  let jobs: LiveJob[] = [];
  let count = 0;
  let loadError = false;
  if (enabled) {
    let query = supabaseAdmin().from(ESTUDIO_TABLE)
      .select("id,title,video_path,audience,executor,scheduled_at,status,link,link_title,comment,message", { count: "exact" })
      .order("scheduled_at", { ascending: false }).order("id");
    if (status) query = query.eq("status", status);
    if (audience) query = query.eq("audience", audience);
    const result = await query.range((page - 1) * size, page * size - 1);
    jobs = (result.data ?? []) as LiveJob[];
    count = result.count ?? 0;
    loadError = Boolean(result.error);
  }
  const href = (number: number) => "/admin/estudio?" + new URLSearchParams({
    status, audience, size: String(size), page: String(number),
  });

  return <div className="mx-auto max-w-6xl space-y-6 p-4 text-slate-100 md:p-8">
    <h1 className="text-2xl font-semibold">Estúdio de Lives</h1>
    {!enabled ? <p role="status" className="text-slate-300">O Estúdio está desativado neste ambiente.</p> :
      loadError ? <p role="alert">Não foi possível carregar os agendamentos.</p> : <>
      <form action="/admin/estudio" className="flex flex-wrap gap-4 items-end">
        <label>Status <select className="ml-2 bg-slate-900 rounded border p-2" name="status" defaultValue={status}>
          <option value="">Todos</option><option value="scheduled">Agendadas</option><option value="running">Em andamento</option>
          <option value="attention">Precisa de atenção</option><option value="finished">Concluídas</option>
          <option value="failed">Falharam</option><option value="cancelled">Canceladas</option>
        </select></label>
        <label>Modo <select className="ml-2 bg-slate-900 rounded border p-2" name="audience" defaultValue={audience}>
          <option value="">Todos</option><option value="practice">Prática</option><option value="public">Público</option>
        </select></label>
        <label>Por página <select className="ml-2 bg-slate-900 rounded border p-2" name="size" defaultValue={size}>
          <option>5</option><option>10</option><option>20</option>
        </select></label>
        <button className="rounded border border-slate-700 px-3 py-2">Filtrar</button>
      </form>
      <LiveStudio jobs={jobs} allowPublic={studioPublicEnabled()} />
      <nav aria-label="Páginas de agendamentos" className="flex gap-4 text-sm">
        {page > 1 && <Link href={href(page - 1)}>Anterior</Link>}
        <span>Página {page} de {Math.max(1, Math.ceil(count / size))}</span>
        {page * size < count && <Link href={href(page + 1)}>Próxima</Link>}
      </nav>
    </>}
  </div>;
}
