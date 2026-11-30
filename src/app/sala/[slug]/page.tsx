import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { webinarMetadata } from "@/lib/webinar-metadata";
import { PublicWebinarRoom } from "@/components/PublicWebinarRoom";
import {
  getActiveSingleWebinar,
  getActiveSingleWebinarRoom,
  singleWebinarStartAt,
} from "@/lib/public-webinar";

// A sala muda de contagem para transmissão no horário da aula.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return webinarMetadata(await getActiveSingleWebinar(slug), { indexable: false });
}

export default async function WaitingRoomPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const room = await getActiveSingleWebinarRoom(slug);
  if (!room) notFound();

  return <PublicWebinarRoom {...room} scheduledStartAtIso={singleWebinarStartAt(room.webinar)} />;
}
