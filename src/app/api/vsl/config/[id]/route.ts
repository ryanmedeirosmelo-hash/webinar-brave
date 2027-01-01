import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { domainAllowed, originHost } from "@/lib/vsl/collect";
import { conversionParam, readSettings, type VslPublicConfig } from "@/lib/vsl/settings";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const origin = request.headers.get("origin");
  // Navegadores omitem Origin em GET da mesma origem: nesse caso vale o Referer.
  const source = origin ?? request.headers.get("referer");
  const host = originHost(source);
  // Painel e página de prévia. Compara com a porta: outro serviço no mesmo host não conta.
  const own = host !== null && new URL(source!).host === request.headers.get("host")?.toLowerCase();
  const reply = (body: unknown, status: number) => Response.json(body, {
    status,
    headers: {
      Vary: "Origin", "Cache-Control": "private, no-store",
      ...(originHost(origin) ? { "Access-Control-Allow-Origin": origin! } : {}),
    },
  });
  if (!/^[0-9a-f]{24}$/.test(id)) return reply({ error: "not_found" }, 404);

  const { data, error } = await supabaseAdmin().from("vsl_players")
    .select("id,bunny_video_id,playlist_url,duration,aspect_ratio,pitch_time,settings,domains,status")
    .eq("id", id).is("archived_at", null).maybeSingle();
  if (error) return reply({ error: "unavailable" }, 503);
  if (!data) return reply({ error: "not_found" }, 404);
  if (!host || (!own && !domainAllowed(host, data.domains))) return reply({ error: "domain_not_allowed" }, 403);
  if (data.status !== "ready" || !data.playlist_url) return reply({ error: "not_ready" }, 409);

  const config: VslPublicConfig = {
    id: data.id, playlist: data.playlist_url,
    poster: data.bunny_video_id ? data.playlist_url.replace(/playlist\.m3u8$/, "thumbnail.jpg") : null,
    duration: data.duration, aspect: Number(data.aspect_ratio),
    pitch: data.pitch_time, settings: readSettings(data.settings),
    param: conversionParam(process.env.VSL_CONVERSION_PARAM),
  };
  return reply(config, 200);
}
