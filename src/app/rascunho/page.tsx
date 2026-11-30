import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-auth";
import { RascunhoReal } from "./_RascunhoReal";
import { resolveVideoUrl } from "@/lib/video-source";
import { getRoomContent, toPublicWebinar } from "@/lib/public-webinar";
import { supportWhatsAppNumber } from "@/lib/whatsapp";
import type { Webinar } from "@/types/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rascunho local — telas do lead",
  robots: { index: false, follow: false },
};

type Tela = "cadastro" | "contagem" | "aovivo" | "encerrada";
const TELAS: Tela[] = ["cadastro", "contagem", "aovivo", "encerrada"];

/** Revisão local das 4 telas do lead com os dados reais do banco.
 *  `?slug=aula-qui` escolhe o webinar, `?tela=aovivo` abre numa tela e
 *  `?modo=escuro` liga o tema escuro. */
export default async function RascunhoPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string; tela?: string; modo?: string }>;
}) {
  // Mostra dados reais (chat, ofertas, checkout) — só para quem está logado no painel.
  await requireAdmin();
  const { slug, tela, modo } = await searchParams;
  const supabase = supabaseAdmin();

  const q = supabase.from("webinars").select("*").eq("status", "active");
  const { data: webinars } = await (slug ? q.eq("slug", slug) : q).limit(1).returns<Webinar[]>();
  const webinar = webinars?.[0];
  if (!webinar) notFound();

  const { messages, offers, sales } = await getRoomContent(webinar.id);

  const videoUrl = resolveVideoUrl(webinar);

  return (
    <RascunhoReal
      webinar={toPublicWebinar(webinar)}
      videoUrl={videoUrl}
      supportWhatsapp={supportWhatsAppNumber(webinar.integrations)}
      messages={messages}
      offers={offers}
      sales={sales}
      telaInicial={TELAS.find((t) => t === tela)}
      escuroInicial={modo === "escuro"}
    />
  );
}
