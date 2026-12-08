import { revalidateTag } from "next/cache";

/**
 * Cache do que as páginas do lead leem do banco: o webinar, a oferta e o
 * roteiro do chat. O banco fica em outra região; sem cache, cada clique num
 * link de convite esperava duas idas e voltas até ele antes de responder.
 *
 * Um único tag para tudo: qualquer gravação do painel invalida o conteúdo
 * público inteiro. Edições são raras e o próximo acesso recarrega do banco —
 * em troca, não existe caminho de gravação que esqueça um tag específico.
 */
export const PUBLIC_CONTENT_TAG = "public-webinar-content";

/**
 * Rede de segurança para edições feitas fora do painel (SQL direto no
 * Supabase): nesse caso a página reflete a mudança em até 1 minuto.
 */
export const PUBLIC_CONTENT_REVALIDATE_SECONDS = 60;

/**
 * Chame depois de toda gravação que muda o que o lead vê (webinar, chat,
 * oferta, vendas). Expira na hora: o próximo acesso já lê do banco.
 */
export function expirePublicContent() {
  revalidateTag(PUBLIC_CONTENT_TAG, { expire: 0 });
}
