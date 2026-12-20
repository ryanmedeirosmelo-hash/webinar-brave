import { LivePlayer } from "@/components/LivePlayer";
import { displayTitle } from "@/components/Brand";
import { videoHint } from "@/lib/video-playback";
import { supportWhatsAppNumber, whatsappGroupUrl } from "@/lib/whatsapp";
import type { PublicWebinarRoomData } from "@/lib/public-webinar";
import { trackingConfigFor } from "@/lib/tracking";
import { WebinarTracking } from "./WebinarTracking";

type Props = PublicWebinarRoomData & {
  scheduledStartAtIso: string;
  /** Código do link de preview do painel, já conferido no servidor. */
  previewCode?: string | null;
};

/**
 * Sala pública sem cadastro: o LivePlayer grava presença anônima por navegador.
 * Com `previewCode`, vira o preview do painel: aula liberada com controles, sem
 * presença, chat, conversão nem pixels de marketing.
 */
export function PublicWebinarRoom({
  webinar,
  messages,
  offers,
  sales,
  scheduledStartAtIso,
  previewCode,
}: Props) {
  const preview = Boolean(previewCode);
  return (
    <main className="min-h-full">
      {!preview && <WebinarTracking config={trackingConfigFor(webinar)} scope={webinar.id} />}
      <LivePlayer
        title={webinar.title}
        presenterName={webinar.presenter_name}
        presenterAvatarUrl={webinar.presenter_avatar_url}
        posterUrl={webinar.capture_image_url}
        brandName={webinar.presenter_name || displayTitle(webinar.title)}
        logoUrl={webinar.logo_url}
        accentColor={webinar.capture_button_color}
        language={webinar.language}
        webinarId={webinar.id}
        supportWhatsapp={supportWhatsAppNumber(webinar.integrations)}
        videoHint={videoHint(webinar)}
        videoAccess={
          previewCode
            ? { kind: "preview", slug: webinar.slug, code: previewCode }
            : { kind: "room", webinarId: webinar.id, sessionStartIso: scheduledStartAtIso }
        }
        previewMode={preview}
        durationSeconds={webinar.duration_seconds}
        scheduledStartAtIso={scheduledStartAtIso}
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
        resumeProgressEnabled={webinar.resume_progress_enabled}
        thankYouPath={`/obrigado/${webinar.slug}`}
        calendarIcsHref={`/agenda/sala/${webinar.slug}`}
        whatsappGroupUrl={whatsappGroupUrl(webinar.integrations)}
      />
    </main>
  );
}
