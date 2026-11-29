import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaptureLanding } from "@/components/CaptureLanding";
import { LivePlayer } from "@/components/LivePlayer";
import { RegisterGate } from "@/components/RegisterGate";
import { nextSessionStart } from "@/lib/time";
import { displayTitle } from "@/components/Brand";
import { resolveVideoUrl } from "@/lib/video-source";
import { supportWhatsAppNumber } from "@/lib/whatsapp";
import {
  getActiveSingleWebinar,
  getRoomContent,
  toPublicWebinar,
} from "@/lib/public-webinar";
import { webinarMetadata } from "@/lib/webinar-metadata";

// Sala de espera = contagem regressiva: precisa renderizar a cada acesso
// (senão o Next cacheia o HTML e congela o horário do build → "encerrada").
export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return webinarMetadata(await getActiveSingleWebinar(slug), { indexable: true });
}

export default async function WebinarLandingPage({ params }: PageProps) {
  const { slug } = await params;
  const webinar = await getActiveSingleWebinar(slug);
  if (!webinar) notFound();

  // Fluxo RECORRENTE (aula-seg/aula-qui): exige cadastro (nome/email/telefone) pra
  // entrar, abre 8h antes, e guarda cache pra cair direto na sala nas próximas
  // semanas. Tem prioridade sobre o modo landing.
  const isWeekly =
    webinar.recurrence_enabled &&
    webinar.recurrence_freq === "weekly" &&
    (webinar.recurrence_days?.length ?? 0) > 0;

  if (isWeekly) {
    const { messages, offers, sales } = await getRoomContent(webinar.id);
    return (
      <main className="min-h-full">
        <RegisterGate
          webinar={toPublicWebinar(webinar)}
          videoUrl={resolveVideoUrl(webinar)}
          supportWhatsapp={supportWhatsAppNumber(webinar.integrations)}
          messages={messages}
          offers={offers}
          sales={sales}
        />
      </main>
    );
  }

  // Modo "sala de espera": a própria landing vira contagem regressiva + player,
  // sem formulário de inscrição. No horário, troca pro vídeo inline (igual /watch).
  // Liga em: Admin → etapa Espera → Página de espera = "Landing Page personalizada".
  if (webinar.waiting_room_page === "landing") {
    const { messages, offers, sales } = await getRoomContent(webinar.id);
    // Sem inscrito: o servidor decide o próximo início (JIT → próximo intervalo).
    const scheduledStartAtIso = nextSessionStart(webinar).toISOString();

    return (
      <main className="min-h-full">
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
          videoUrl={resolveVideoUrl(webinar)}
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
        />
      </main>
    );
  }

  return (
    <main className="min-h-full">
      <CaptureLanding webinar={webinar} />
    </main>
  );
}
