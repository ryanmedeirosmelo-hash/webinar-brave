import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/server";
import { LivePlayer } from "@/components/LivePlayer";
import { displayTitle } from "@/components/Brand";
import { resolveVideoUrl } from "@/lib/video-source";
import { supportWhatsAppNumber, whatsappGroupUrl } from "@/lib/whatsapp";
import {
  getRoomContent,
  getRoomOffers,
  getWebinarById,
  roomScriptSrc,
} from "@/lib/public-webinar";
import { webinarMetadata } from "@/lib/webinar-metadata";
import { RemoveQueryParam } from "@/components/LeadTracking";
import type { Registration } from "@/types/db";

type PageProps = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ preview?: string; inscrito?: string }>;
};

/** Inscrição do link pessoal. Memoizado: metadados e página usam a mesma busca. */
const getRegistration = cache(async (token: string) => {
  const { data } = await supabaseAdmin()
    .from("registrations")
    .select("*")
    .eq("access_token", token)
    .maybeSingle<Registration>();
  return data ?? null;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const registration = await getRegistration(token);
  const webinar = registration ? await getWebinarById(registration.webinar_id) : null;
  // O link carrega o token pessoal do inscrito: nunca indexar.
  return webinarMetadata(webinar, { indexable: false });
}

export default async function WatchPage({ params, searchParams }: PageProps) {
  const { token } = await params;
  const { preview, inscrito } = await searchParams;
  const previewMode = preview === "1" || preview === "true";
  /** Chegou agora, direto do formulário de cadastro. */
  const justRegistered = inscrito === "1" && !previewMode;

  const registration = await getRegistration(token);
  if (!registration) notFound();

  // Vem do cache: não é mais uma ida ao banco depois da inscrição.
  const webinar = await getWebinarById(registration.webinar_id);
  if (!webinar) notFound();

  // Webinar no ar: o roteiro do chat sai do HTML e é baixado pela sala (CDN).
  // Fora do ar o link pessoal continua abrindo, mas a rota pública só serve
  // webinars ativos — então o roteiro segue embutido.
  const scriptSrc = webinar.status === "active" ? roomScriptSrc(webinar.id) : null;
  const viewerKey = `${registration.id}:${registration.scheduled_start_at}`;
  const [room, { data: watchSession }] = await Promise.all([
    scriptSrc
      ? getRoomOffers(webinar.id).then((offers) => ({ offers, messages: undefined, sales: undefined }))
      : getRoomContent(webinar.id),
    // O ponto salvo só é usado com a continuidade ligada.
    webinar.resume_progress_enabled
      ? supabaseAdmin()
          .from("watch_sessions")
          .select("last_position_seconds")
          .eq("viewer_key", viewerKey)
          .maybeSingle<{ last_position_seconds: number | null }>()
      : Promise.resolve({ data: null }),
  ]);

  return (
    <main className="min-h-full">
      {/* Sem pixels/GTM aqui: a URL carrega o token pessoal do inscrito e iria
          inteira para Meta/Google/TikTok. O Lead já saiu da página de captura. */}
      {justRegistered && <RemoveQueryParam param="inscrito" />}
      <LivePlayer
        title={webinar.title}
        presenterName={webinar.presenter_name}
        presenterAvatarUrl={webinar.presenter_avatar_url}
        posterUrl={webinar.capture_image_url}
        brandName={webinar.presenter_name || displayTitle(webinar.title)}
        logoUrl={webinar.logo_url}
        accentColor={webinar.capture_button_color}
        language={webinar.language}
        videoUrl={resolveVideoUrl(webinar)}
        durationSeconds={webinar.duration_seconds}
        scheduledStartAtIso={registration.scheduled_start_at}
        timezone={webinar.timezone}
        messages={room.messages}
        offers={room.offers}
        sales={room.sales}
        scriptSrc={scriptSrc}
        salesTitle={webinar.sales_notification_title}
        autoplay={webinar.video_autoplay}
        fullscreen={webinar.video_fullscreen}
        audience={{
          enabled: webinar.audience_enabled,
          mode: webinar.audience_mode,
          min: webinar.audience_min,
          max: webinar.audience_max,
        }}
        registrationToken={token}
        initialResumeSeconds={
          webinar.resume_progress_enabled ? Math.max(0, watchSession?.last_position_seconds ?? 0) : 0
        }
        hasStarted={webinar.resume_progress_enabled && !!watchSession}
        resumeProgressEnabled={webinar.resume_progress_enabled}
        webinarId={webinar.id}
        viewerName={registration.name}
        supportWhatsapp={supportWhatsAppNumber(webinar.integrations)}
        thankYouPath={`/obrigado/${webinar.slug}`}
        previewMode={previewMode}
        calendarIcsHref={`/agenda/${encodeURIComponent(token)}`}
        whatsappGroupUrl={whatsappGroupUrl(webinar.integrations)}
        justRegistered={justRegistered}
      />
    </main>
  );
}
