import { supabaseAdmin } from "@/lib/supabase/server";
import { icsResponse, webinarCalendarEvent } from "@/lib/calendar-response";
import { headers } from "next/headers";
import { absoluteFromHeaders } from "@/lib/request-origin";
import type { Registration, Webinar } from "@/types/db";

export const dynamic = "force-dynamic";

/** Agenda do inscrito: horário da sessão dele e o link pessoal da sala. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = supabaseAdmin();
  const { data: registration } = await supabase
    .from("registrations")
    .select("id, webinar_id, scheduled_start_at")
    .eq("access_token", token)
    .maybeSingle<Pick<Registration, "id" | "webinar_id" | "scheduled_start_at">>();
  if (!registration) return new Response("Inscrição não encontrada", { status: 404 });

  const { data: webinar } = await supabase
    .from("webinars")
    .select("id, title, duration_seconds, presenter_name, language")
    .eq("id", registration.webinar_id)
    .maybeSingle<Pick<Webinar, "id" | "title" | "duration_seconds" | "presenter_name" | "language">>();
  if (!webinar) return new Response("Webinar não encontrado", { status: 404 });

  return icsResponse(
    webinarCalendarEvent(webinar, {
      uid: `${registration.id}@autowebinar`,
      startIso: registration.scheduled_start_at,
      url: absoluteFromHeaders(await headers(), `/watch/${token}`, request.url),
    })
  );
}
