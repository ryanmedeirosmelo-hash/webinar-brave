import Link from "next/link";

/** 404 dentro do painel (ex.: link para um webinar excluído). A 404 do site é
 *  a das páginas do lead e mandaria o admin para a página pública. */
export default function AdminNotFound() {
  return (
    <div className="mx-auto max-w-lg p-8">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6">
        <h2 className="text-lg font-semibold text-white">Não encontramos esta página</h2>
        <p className="mt-2 text-sm text-slate-400">
          O webinar pode ter sido excluído ou o link está incompleto.
        </p>
        <Link
          href="/admin"
          className="mt-5 inline-flex rounded-lg bg-[#cbad78] px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-[#dcc28f]"
        >
          Voltar aos webinars
        </Link>
      </div>
    </div>
  );
}
