import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { webinarMetadata } from "@/lib/webinar-metadata";
import { PublicWebinarRoom } from "@/components/PublicWebinarRoom";
import {
  getActiveSingleWebinar,
  getActiveSingleWebinarRoom,
  getPreviewWebinar,
  getRoomContent,
  singleWebinarStartAt,
} from "@/lib/public-webinar";

// A sala muda de contagem para transmissão no horário da aula.
export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

/** `?preview=<código>` do painel; repetido ou vazio conta como ausente. */
function previewParam(value: string | string[] | undefined): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { slug } = await params;
  const code = previewParam((await searchParams).preview);
  if (code) {
    const webinar = await getPreviewWebinar(slug, code);
    if (webinar) {
      // O código fica na URL: nenhum Referer pode levá-lo para fora daqui.
      return { ...webinarMetadata(webinar, { indexable: false }), referrer: "no-referrer" };
    }
  }
  return webinarMetadata(await getActiveSingleWebinar(slug), { indexable: false });
}

export default async function WaitingRoomPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const code = previewParam((await searchParams).preview);

  // Código certo → preview do painel. Errado → sala normal, como se o parâmetro
  // não existisse (não confirma nem nega que o código seja de outro webinar).
  if (code) {
    const webinar = await getPreviewWebinar(slug, code);
    if (webinar) {
      const content = await getRoomContent(webinar.id);
      return (
        <PublicWebinarRoom
          webinar={webinar}
          {...content}
          scheduledStartAtIso={singleWebinarStartAt(webinar)}
          previewCode={code}
        />
      );
    }
  }

  const room = await getActiveSingleWebinarRoom(slug);
  if (!room) notFound();

  return <PublicWebinarRoom {...room} scheduledStartAtIso={singleWebinarStartAt(room.webinar)} />;
}
