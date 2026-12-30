import type { Metadata } from "next";
import { supabaseAdmin } from "@/lib/supabase/server";
import { PORTUGUESE_CHRISTMAS_WEBINAR_ID } from "@/lib/christmas-sessions";
import { notFound, redirect } from "next/navigation";
import { webinarMetadata } from "@/lib/webinar-metadata";
import { trackingConfigFor } from "@/lib/tracking";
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
  if (!webinar && slug === "especial-natal-s") {
    const { data: renamed } = await supabaseAdmin().from("webinars").select("slug").eq("id", PORTUGUESE_CHRISTMAS_WEBINAR_ID).eq("status", "active").maybeSingle<{ slug: string }>();
    if (renamed?.slug) redirect(`/captura/${encodeURIComponent(renamed.slug)}`);
  }
  if (!webinar && slug === "especial-de-navidad-sesiones") redirect("/captura/classe-protocolo-sesiones");
  if (!webinar) notFound();

  return (
    <>
      <WebinarTracking config={trackingConfigFor(webinar)} scope={webinar.id} />
      <CaptureLanding webinar={webinar} />
    </>
  );
}
