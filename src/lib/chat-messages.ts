import type { supabaseAdmin } from "@/lib/supabase/server";
import type { RoomChatMessage } from "@/types/db";

const CHAT_COLUMNS = "id, at_seconds, author_name, message, from_previous_session";
const API_PAGE_SIZE = 1000;

export function listChatMessages(
  supabase: ReturnType<typeof supabaseAdmin>,
  webinarId: string,
  from: number,
  pageSize: number,
  exactCount = false
) {
  return supabase
    .from("chat_messages")
    .select(CHAT_COLUMNS, exactCount ? { count: "exact" } : undefined)
    .eq("webinar_id", webinarId)
    .order("at_seconds", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1)
    .returns<RoomChatMessage[]>();
}

export async function getAllChatMessages(
  supabase: ReturnType<typeof supabaseAdmin>,
  webinarId: string
): Promise<RoomChatMessage[]> {
  const messages: RoomChatMessage[] = [];
  let total: number | null = null;
  // PostgREST caps each response at 1,000 rows.
  for (let from = 0; ; from += API_PAGE_SIZE) {
    const { data, count, error } = await listChatMessages(supabase, webinarId, from, API_PAGE_SIZE, from === 0);
    if (error) throw new Error(`Falha ao carregar o chat: ${error.message}`);
    if (from === 0) total = count;
    messages.push(...data);
    if (data.length < API_PAGE_SIZE || (total !== null && messages.length >= total)) return messages;
  }
}
