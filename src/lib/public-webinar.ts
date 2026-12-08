import { cache } from "react";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/server";
import { nextSessionStart } from "@/lib/time";
import {
  PUBLIC_CONTENT_REVALIDATE_SECONDS,
  PUBLIC_CONTENT_TAG,
} from "@/lib/public-content-cache";
import type {
  PublicWebinar,
  RoomChatMessage,
  RoomOffer,
  RoomSale,
  Webinar,
} from "@/types/db";

/** Só os campos que o chat, a oferta e as notificações de venda exibem. */
const CHAT_COLUMNS = "id, at_seconds, author_name, message, from_previous_session";
const OFFER_COLUMNS =
  "id, title, body, cta_label, cta_url, show_at_seconds, hide_at_seconds, image_url, image_desktop_url, original_price, offer_price, price_original_text, price_offer_text, disabled, open_same_window";
const SALE_COLUMNS = "id, at_seconds, buyer_name, buyer_city, product_label";

/** Formato que o painel grava (slugify). Qualquer outra coisa — robô atrás de
 *  /wp-login.php, link quebrado — vira 404 sem consultar banco nem cache. */
const SLUG = /^[a-z0-9-]{1,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Chat e notificações de venda: o roteiro que o chat segue no tempo. */
export type RoomScript = {
  messages: RoomChatMessage[];
  sales: RoomSale[];
};

export type RoomContent = RoomScript & {
  offers: RoomOffer[];
};

/**
 * Sala pública. O roteiro do chat NÃO vem junto: com mais de mil mensagens ele
 * pesava ~300 KB no HTML de toda página de convite, inclusive na contagem
 * regressiva, quando nem aparece. O player baixa de `scriptSrc` (servido pelo
 * CDN) no último minuto da contagem ou ao entrar com a aula em andamento.
 */
export type PublicWebinarRoomData = {
  webinar: Webinar;
  offers: RoomOffer[];
  scriptSrc: string;
};

const cached = { tags: [PUBLIC_CONTENT_TAG], revalidate: PUBLIC_CONTENT_REVALIDATE_SECONDS };

/*
 * Os buscadores abaixo LANÇAM em erro do banco em vez de devolver vazio: o que
 * uma função cacheada devolve fica guardado, e uma falha momentânea viraria
 * 404 ou sala sem oferta por um minuto. Quem chama decide o que fazer.
 */

const webinarBySlug = unstable_cache(
  async (slug: string): Promise<Webinar | null> => {
    const { data, error } = await supabaseAdmin()
      .from("webinars")
      .select("*")
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle<Webinar>();
    if (error) throw new Error(`Falha ao ler o webinar ${slug}: ${error.message}`);
    return data ?? null;
  },
  ["public-webinar-by-slug"],
  cached
);

const webinarById = unstable_cache(
  async (id: string): Promise<Webinar | null> => {
    const { data, error } = await supabaseAdmin()
      .from("webinars")
      .select("*")
      .eq("id", id)
      .maybeSingle<Webinar>();
    if (error) throw new Error(`Falha ao ler o webinar ${id}: ${error.message}`);
    return data ?? null;
  },
  ["public-webinar-by-id"],
  cached
);

const offersByWebinar = unstable_cache(
  async (webinarId: string): Promise<RoomOffer[]> => {
    const { data, error } = await supabaseAdmin()
      .from("offers")
      .select(OFFER_COLUMNS)
      .eq("webinar_id", webinarId)
      .order("show_at_seconds", { ascending: true })
      .returns<RoomOffer[]>();
    if (error) throw new Error(`Falha ao ler as ofertas de ${webinarId}: ${error.message}`);
    return data ?? [];
  },
  ["public-room-offers"],
  cached
);

const scriptByWebinar = unstable_cache(
  async (webinarId: string): Promise<RoomScript> => {
    const supabase = supabaseAdmin();
    const [chat, sales] = await Promise.all([
      supabase
        .from("chat_messages")
        .select(CHAT_COLUMNS)
        .eq("webinar_id", webinarId)
        .order("at_seconds", { ascending: true })
        .returns<RoomChatMessage[]>(),
      supabase
        .from("sales_notifications")
        .select(SALE_COLUMNS)
        .eq("webinar_id", webinarId)
        .order("at_seconds", { ascending: true })
        .returns<RoomSale[]>(),
    ]);
    const error = chat.error ?? sales.error;
    if (error) throw new Error(`Falha ao ler o roteiro de ${webinarId}: ${error.message}`);
    return { messages: chat.data ?? [], sales: sales.data ?? [] };
  },
  ["public-room-script"],
  cached
);

/**
 * Webinar ativo pelo slug. Memoizado por requisição (a página e o
 * `generateMetadata` dela pedem o mesmo webinar) e cacheado entre
 * requisições até o painel gravar algo.
 */
export const getActiveSingleWebinar = cache(async (slug: string): Promise<Webinar | null> => {
  if (!SLUG.test(slug)) return null;
  try {
    return await webinarBySlug(slug);
  } catch (error) {
    console.error(error);
    return null;
  }
});

/** Webinar de qualquer status pelo id — o link pessoal (/watch) segue valendo. */
export const getWebinarById = cache(async (id: string): Promise<Webinar | null> => {
  if (!UUID.test(id)) return null;
  try {
    return await webinarById(id);
  } catch (error) {
    console.error(error);
    return null;
  }
});

/** Ofertas da sala, em ordem de exibição. Falha do banco = sala sem oferta. */
export async function getRoomOffers(webinarId: string): Promise<RoomOffer[]> {
  try {
    return await offersByWebinar(webinarId);
  } catch (error) {
    console.error(error);
    return [];
  }
}

/** Endereço do roteiro do chat que o player baixa sob demanda. */
export function roomScriptSrc(webinarId: string) {
  return `/api/sala/${webinarId}/roteiro`;
}

/**
 * Roteiro de um webinar ATIVO para a rota pública que o player consulta.
 * `null` = não existe ou não está no ar. Lança em erro do banco, para a rota
 * responder 503 sem cache e o player tentar de novo.
 */
export async function getPublicRoomScript(webinarId: string): Promise<RoomScript | null> {
  if (!UUID.test(webinarId)) return null;
  const webinar = await webinarById(webinarId);
  if (!webinar || webinar.status !== "active") return null;
  return scriptByWebinar(webinarId);
}

/**
 * Chat, ofertas e vendas juntos, embutidos na página. Só para o que não pode
 * depender da rota pública: a revisão do painel (/rascunho) e o link pessoal
 * de um webinar que saiu do ar.
 */
export async function getRoomContent(webinarId: string): Promise<RoomContent> {
  const [offers, script] = await Promise.all([
    getRoomOffers(webinarId),
    scriptByWebinar(webinarId).catch((error: unknown): RoomScript => {
      console.error(error);
      return { messages: [], sales: [] };
    }),
  ]);
  return { ...script, offers };
}

/** Dados da sala pública, compartilhados entre a espera e a transmissão. */
export async function getActiveSingleWebinarRoom(
  slug: string
): Promise<PublicWebinarRoomData | null> {
  const webinar = await getActiveSingleWebinar(slug);
  if (!webinar) return null;
  return {
    webinar,
    offers: await getRoomOffers(webinar.id),
    scriptSrc: roomScriptSrc(webinar.id),
  };
}

/**
 * Remove o que nunca pode chegar ao navegador antes de entregar o webinar a um
 * componente de cliente: `integrations` guarda tokens de CRM e URLs de webhook.
 */
export function toPublicWebinar(webinar: Webinar): PublicWebinar {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { integrations, internal_name, ...publicFields } = webinar;
  return publicFields;
}

/**
 * O webinar único respeita sua data real. O fallback mantém a sala utilizável
 * para webinars legados que ainda não receberam uma data no painel.
 */
export function singleWebinarStartAt(webinar: Webinar): string {
  // Quando a repetição está ativa, `start_at` define só a primeira referência
  // de horário. A sala precisa acompanhar a ocorrência atual/próxima, não ficar
  // presa à data original depois do primeiro sábado.
  if (webinar.type === "just_in_time" || webinar.recurrence_enabled) return nextSessionStart(webinar).toISOString();

  if (webinar.start_at && !Number.isNaN(new Date(webinar.start_at).getTime())) {
    return webinar.start_at;
  }
  return nextSessionStart(webinar).toISOString();
}

export function isSingleWebinarLive(webinar: Webinar, nowMs = Date.now()): boolean {
  const startMs = new Date(singleWebinarStartAt(webinar)).getTime();
  const endMs = startMs + Math.max(0, webinar.duration_seconds) * 1_000;
  return nowMs >= startMs && nowMs < endMs;
}
