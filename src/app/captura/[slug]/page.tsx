import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { webinarMetadata } from "@/lib/webinar-metadata";
import { trackingConfig } from "@/lib/tracking";
import { WebinarTracking } from "@/components/WebinarTracking";
import { CaptureLanding } from "@/components/CaptureLanding";
import { getActiveSingleWebinar } from "@/lib/public-webinar";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return webinarMetadata(await getActiveSingleWebinar(slug), { indexable: true });
}

/** Página de captura com URL própria para campanhas e anúncios. */
export default async function CapturePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const webinar = await getActiveSingleWebinar(slug);
  if (!webinar) notFound();

  return (
    <>
      <WebinarTracking config={trackingConfig(webinar.integrations)} scope={webinar.id} />
      <CaptureLanding webinar={webinar} />
    </>
  );
}
