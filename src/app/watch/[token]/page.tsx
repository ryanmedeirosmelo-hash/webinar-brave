import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/server";
import { LivePlayer } from "@/components/LivePlayer";
import { displayTitle } from "@/components/Brand";
import { resolveVideoUrl } from "@/lib/video-source";
import { supportWhatsAppNumber, whatsappGroupUrl } from "@/lib/whatsapp";
import { getRoomContent } from "@/lib/public-webinar";
import { webinarMetadata } from "@/lib/webinar-metadata";
import { trackingConfig } from "@/lib/tracking";
import { leadEventId } from "@/lib/lead-event";
import { leadTargets, WebinarTracking } from "@/components/WebinarTracking";
import { LeadEvent } from "@/components/LeadTracking";
import type { Webinar, Registration } from "@/types/db";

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

const getWebinarById = cache(async (id: string) => {
  const { data } = await supabaseAdmin()
    .from("webinars")
    .select("*")
    .eq("id", id)
    .maybeSingle<Webinar>();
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

  const viewerKey = `${registration.id}:${registration.scheduled_start_at}`;
  const [webinar, { messages, offers, sales }, { data: watchSession }] = await Promise.all([
    getWebinarById(registration.webinar_id),
    getRoomContent(registration.webinar_id),
    supabaseAdmin()
      .from("watch_sessions")
      .select("last_position_seconds")
      .eq("viewer_key", viewerKey)
      .maybeSingle<{ last_position_seconds: number | null }>(),
  ]);
  if (!webinar) notFound();
  const tracking = trackingConfig(webinar.integrations);

  return (
    <main className="min-h-full">
      {!previewMode && <WebinarTracking config={tracking} scope={webinar.id} />}
      {justRegistered && (
        <LeadEvent eventId={leadEventId(token)} targets={leadTargets(tracking)} param="inscrito" />
      )}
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
        messages={messages}
        offers={offers}
        sales={sales}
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
