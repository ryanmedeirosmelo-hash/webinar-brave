import { getActiveSingleWebinar, singleWebinarStartAt } from "@/lib/public-webinar";
import { icsResponse, webinarCalendarEvent } from "@/lib/calendar-response";
import { headers } from "next/headers";
import { absoluteFromHeaders } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/** Agenda da sala pública (sem inscrição): próxima sessão do webinar. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const webinar = await getActiveSingleWebinar(slug);
  if (!webinar) return new Response("Webinar não encontrado", { status: 404 });

  const startIso = singleWebinarStartAt(webinar);
  return icsResponse(
    webinarCalendarEvent(webinar, {
      uid: `${webinar.id}-${startIso}@autowebinar`,
      startIso,
      // /entrar decide na hora: antes da aula leva à espera; durante, à transmissão.
      url: absoluteFromHeaders(await headers(), `/entrar/${slug}`, request.url),
    })
  );
}
