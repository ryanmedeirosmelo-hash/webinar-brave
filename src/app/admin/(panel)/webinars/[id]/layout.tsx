import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { supabaseAdmin } from "@/lib/supabase/server";
import { archiveWebinar, deleteWebinarPermanently, restoreWebinar } from "@/app/admin/actions";
import { ConfirmAction } from "@/components/ConfirmAction";
import { Icon } from "@/components/Icon";
import { displayTitle } from "@/components/Brand";
import { Stepper } from "./_Stepper";

export default async function WebinarWizardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { data: w } = await supabaseAdmin()
    .from("webinars")
    .select("id, internal_name, title, slug, status")
    .eq("id", id)
    .single<{ id: string; internal_name: string | null; title: string; slug: string; status: string }>();
  if (!w) notFound();
  const archived = w.status === "archived";

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex items-end justify-between mb-5 gap-3 flex-wrap">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-[#cbad78] transition"
          >
            ← Webinars
          </Link>
          <h1 className="text-xl font-bold text-white mt-1 tracking-tight">
            {w.internal_name || displayTitle(w.title)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/ao-vivo/${w.id}`} className="rounded-lg border border-emerald-500/40 px-3 py-2 text-sm text-emerald-300 hover:bg-emerald-500/10">Audiência ao vivo</Link>
          <Link
            href={`/${w.slug}`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/70 px-3 py-2 text-sm text-slate-300 hover:border-[#cbad78]/70 hover:bg-[#cbad78]/10 transition"
          >
            <Icon name="external" size={15} /> Ver página
          </Link>
          {!archived && (
            <ConfirmAction
              action={archiveWebinar}
              fields={{ id: w.id }}
              confirmText={w.slug}
              triggerClassName="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10 transition"
              trigger={
                <>
                  <Icon name="archive" size={15} /> Arquivar
                </>
              }
              title="Arquivar este webinar?"
              description={
                <>
                  <p>
                    O webinar sai do ar na hora: a página de inscrição, a sala e os links enviados param de
                    abrir.
                  </p>
                  <p>Inscrições, métricas e cliques continuam guardados. Você pode restaurar depois.</p>
                </>
              }
              confirmLabel="Arquivar webinar"
            />
          )}
        </div>
      </div>

      {archived && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4">
          <p className="text-sm text-amber-200">
            <strong className="font-semibold">Webinar arquivado.</strong> Está fora do ar; os dados continuam
            guardados.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <form action={restoreWebinar}>
              <input type="hidden" name="id" value={w.id} />
              <button className="rounded-lg bg-amber-400 px-3 py-2 text-sm font-semibold text-amber-950 transition hover:bg-amber-300">
                Restaurar como rascunho
              </button>
            </form>
            <ConfirmAction
              action={deleteWebinarPermanently}
              fields={{ id: w.id }}
              confirmText={w.slug}
              triggerClassName="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10 transition"
              trigger={
                <>
                  <Icon name="trash" size={15} /> Excluir definitivamente
                </>
              }
              title="Excluir definitivamente?"
              description={
                <>
                  <p className="font-medium text-red-300">Esta ação não pode ser desfeita.</p>
                  <p>
                    Apaga o webinar e, junto com ele, todas as inscrições, métricas de audiência e cliques
                    na oferta.
                  </p>
                </>
              }
              confirmLabel="Excluir para sempre"
            />
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 py-5 mb-6 shadow-lg shadow-black/20">
        <Stepper webinarId={w.id} />
      </div>

      {children}
    </div>
  );
}
