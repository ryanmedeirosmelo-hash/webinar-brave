import { getPublicRoomScript } from "@/lib/public-webinar";

export const runtime = "nodejs";

/**
 * Roteiro do chat (mensagens + notificações de venda) de um webinar no ar.
 *
 * Fica fora do HTML da sala de propósito: são ~300 KB que o lead só precisa
 * quando a aula começa. O player busca aqui no último minuto da contagem ou ao
 * entrar com a aula em andamento.
 *
 * O conteúdo é igual para todo mundo, então o CDN guarda a resposta perto do
 * lead e uma turma inteira entrando junto não chega a esta função. O TTL é
 * curto porque o CDN não fica sabendo das edições do painel: uma mudança no
 * chat aparece para os leads em até ~30 s (o preview do painel fura o cache).
 */
const CDN_CACHE = "public, max-age=0, s-maxage=30, stale-while-revalidate=300";
const NO_STORE = "private, no-store";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const script = await getPublicRoomScript(id);
    if (!script) {
      return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": NO_STORE } });
    }
    return Response.json(script, { headers: { "cache-control": CDN_CACHE } });
  } catch (error) {
    console.error(error);
    // Sem cache: o player tenta de novo e a próxima resposta já pode vir certa.
    return Response.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": NO_STORE } });
  }
}
