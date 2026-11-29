import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Página não encontrada",
  robots: { index: false, follow: false },
};

/**
 * 404 das páginas do lead (slug errado, link antigo, webinar arquivado). Sem
 * isto aparecia a tela padrão do Next, em inglês. Bilíngue porque não dá para
 * saber o idioma de um webinar que não existe.
 */
export default function NotFound() {
  return (
    <main className="hw-theme grid min-h-dvh place-items-center px-5 py-16 text-center">
      <div className="max-w-md">
        <p className="inline-flex rounded-full bg-[var(--hw-chip)] px-3 py-1 text-[13px] font-semibold text-[var(--hw-muted)]">
          Erro 404
        </p>
        <h1 className="mt-5 text-[28px] font-bold leading-tight tracking-tight">
          Não encontramos esta página
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-[var(--hw-muted)]">
          O link pode estar incompleto ou esta aula não está mais disponível. Confira a mensagem que
          você recebeu por e-mail ou WhatsApp.
        </p>
        <p lang="es" className="mt-3 text-[14px] leading-relaxed text-[var(--hw-muted)]">
          No encontramos esta página. Revisa el enlace que recibiste por correo o WhatsApp.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex items-center justify-center rounded-full bg-[var(--hw-red)] px-6 py-3 text-[15px] font-semibold text-white transition hover:bg-[var(--hw-red-hover)]"
        >
          Ver aulas disponíveis
        </Link>
      </div>
    </main>
  );
}
