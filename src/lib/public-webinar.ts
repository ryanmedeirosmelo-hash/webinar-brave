import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/server";
import { nextSessionStart } from "@/lib/time";
import { previewCodeMatches } from "@/lib/preview-code";
import type {
  PublicWebinar,
  RoomChatMessage,
  RoomOffer,
  RoomSale,
  Webinar,
} from "@/types/db";

/** Só os campos que o chat, a oferta e as notificações de venda exibem. */
const CHAT_COLUMNS = "id, at_seconds, author_name, message, from_previous_session";
export const OFFER_COLUMNS =
  "id, title, body, cta_label, cta_url, show_at_seconds, hide_at_seconds, image_url, image_desktop_url, original_price, offer_price, price_original_text, price_offer_text, disabled, open_same_window";
const SALE_COLUMNS = "id, at_seconds, buyer_name, buyer_city, product_label";

export type RoomContent = {
  messages: RoomChatMessage[];
  offers: RoomOffer[];
  sales: RoomSale[];
};

export type PublicWebinarRoomData = RoomContent & { webinar: Webinar };

/**
 * Webinar ativo pelo slug. Memoizado por requisição: a página e o
 * `generateMetadata` dela pedem o mesmo webinar e o banco é consultado uma vez.
 */
export const getActiveSingleWebinar = cache(async (slug: string): Promise<Webinar | null> => {
  const { data } = await supabaseAdmin()
    .from("webinars")
    .select("*")
    .eq("slug", slug)
    .eq("status", "active")
    .maybeSingle<Webinar>();

  return data ?? null;
});

/** Chat, ofertas e vendas da sala — o roteiro que o player segue no tempo. */
export async function getRoomContent(webinarId: string): Promise<RoomContent> {
  const supabase = supabaseAdmin();
  const [{ data: messages }, { data: offers }, { data: sales }] = await Promise.all([
    supabase
      .from("chat_messages")
      .select(CHAT_COLUMNS)
      .eq("webinar_id", webinarId)
      .order("at_seconds", { ascending: true })
      .returns<RoomChatMessage[]>(),
    supabase
      .from("offers")
      .select(OFFER_COLUMNS)
      .eq("webinar_id", webinarId)
      .order("show_at_seconds", { ascending: true })
      .returns<RoomOffer[]>(),
    supabase
      .from("sales_notifications")
      .select(SALE_COLUMNS)
      .eq("webinar_id", webinarId)
      .order("at_seconds", { ascending: true })
      .returns<RoomSale[]>(),
  ]);

  return {
    messages: messages ?? [],
    offers: offers ?? [],
    sales: sales ?? [],
  };
}

/** Dados da sala pública, compartilhados entre a espera e a transmissão. */
export async function getActiveSingleWebinarRoom(
  slug: string
): Promise<PublicWebinarRoomData | null> {
  const webinar = await getActiveSingleWebinar(slug);
  if (!webinar) return null;
  return { webinar, ...(await getRoomContent(webinar.id)) };
}

/**
 * Remove o que nunca pode chegar ao navegador antes de entregar o webinar a um
 * componente de cliente: `integrations` guarda tokens de CRM e URLs de webhook;
 * `preview_code` abre a aula a qualquer hora.
 */
export function toPublicWebinar(webinar: Webinar): PublicWebinar {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { integrations, internal_name, preview_code, ...publicFields } = webinar;
  return publicFields;
}

/**
 * Webinar do link de preview do painel. Vale para publicados e rascunhos (para
 * revisar antes de publicar), nunca para arquivados. Código errado ou ausente
 * devolve null — a página segue como sala normal, sem revelar que o slug existe.
 */
export const getPreviewWebinar = cache(async (slug: string, code: string): Promise<Webinar | null> => {
  const { data, error } = await supabaseAdmin()
    .from("webinars")
    .select("*")
    .eq("slug", slug)
    .in("status", ["active", "draft"])
    .maybeSingle<Webinar>();
  if (error || !data) return null;
  return previewCodeMatches(data.preview_code, code) ? data : null;
});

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
