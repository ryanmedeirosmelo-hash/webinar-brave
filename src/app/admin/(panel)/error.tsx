"use client";

/**
 * Erro em uma tela do painel (falha ao salvar ou ao ler do banco). Sem isto,
 * qualquer falha virava a tela de erro genérica do Next e o trabalho parecia
 * perdido. O "Tentar de novo" refaz a tela sem sair do painel.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg p-8" role="alert">
      <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-6">
        <h2 className="text-lg font-semibold text-white">Não foi possível concluir esta ação</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">
          Pode ter sido uma instabilidade de conexão com o banco. Nada do que já estava salvo foi
          perdido. Tente de novo; se continuar, recarregue a página.
        </p>
        {error.digest && (
          <p className="mt-3 text-xs text-slate-500">
            Código para suporte: <code className="text-slate-400">{error.digest}</code>
          </p>
        )}
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-[#cbad78] px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-[#dcc28f]"
          >
            Tentar de novo
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:border-slate-500"
          >
            Recarregar página
          </button>
        </div>
      </div>
    </div>
  );
}
