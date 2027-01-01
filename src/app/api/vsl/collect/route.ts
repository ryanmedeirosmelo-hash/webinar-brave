import type { NextRequest } from "next/server";
import { parseClientInfo } from "@/lib/client-info";
import { supabaseAdmin } from "@/lib/supabase/server";
import { countryName, deviceType, domainAllowed, isBot, MAX_BODY_BYTES, originHost, parseBatch } from "@/lib/vsl/collect";

/** O player envia como text/plain para não exigir preflight a cada lote. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = originHost(origin);
  const reply = (status: number) => new Response(null, {
    status,
    headers: { Vary: "Origin", "Cache-Control": "no-store", ...(host ? { "Access-Control-Allow-Origin": origin! } : {}) },
  });
  if (!host) return reply(403);
  if (isBot(request.headers.get("user-agent"))) return reply(204);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return reply(413);
  const batch = parseBatch(await request.text());
  if (!batch) return reply(400);

  const db = supabaseAdmin();
  const { data: player, error } = await db.from("vsl_players").select("domains")
    .eq("id", batch.player).is("archived_at", null).maybeSingle();
  if (error) return reply(503);
  if (!player || !domainAllowed(host, player.domains)) return reply(403);

  const client = parseClientInfo(request.headers);
  const { error: failed } = await db.rpc("vsl_collect", {
    p_player: batch.player, p_session: batch.session, p_device: batch.device, p_events: batch.events,
    p_meta: {
      domain: host, params: batch.params, country: countryName(client.country),
      device_type: deviceType(client.device), os: client.os, browser: client.browser,
    },
  });
  if (failed) console.error("[vsl] coleta", failed.code);
  return reply(failed ? 503 : 204);
}
