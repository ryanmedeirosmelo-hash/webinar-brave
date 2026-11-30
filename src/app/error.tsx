"use client";

/**
 * Erro numa página do lead (cadastro, sala, obrigado). Melhor uma mensagem
 * clara com "tentar de novo" do que a tela técnica do Next: na sala, recarregar
 * já devolve a pessoa ao ponto atual da aula. Bilíngue porque a falha pode
 * acontecer antes de sabermos o idioma do webinar.
 */
export default function PublicError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="hw-theme grid min-h-dvh place-items-center px-5 py-16 text-center">
      <div className="max-w-md">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight">
          Ops, algo não carregou
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-[var(--hw-muted)]">
          Pode ser a conexão. Toque abaixo para tentar de novo — se a aula já começou, você volta
          direto para o ponto atual.
        </p>
        <p lang="es" className="mt-3 text-[14px] leading-relaxed text-[var(--hw-muted)]">
          Algo no cargó. Toca abajo para intentarlo de nuevo.
        </p>
        <button
          type="button"
          onClick={() => {
            reset();
            window.location.reload();
          }}
          className="mt-8 inline-flex items-center justify-center rounded-full bg-[var(--hw-red)] px-6 py-3 text-[15px] font-semibold text-white transition hover:bg-[var(--hw-red-hover)]"
        >
          Tentar de novo
        </button>
      </div>
    </main>
  );
}
