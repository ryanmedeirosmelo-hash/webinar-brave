import type { Metadata } from "next";
import { headers } from "next/headers";
import { displayTitle } from "@/components/Brand";
import { paragraphs } from "@/lib/rich-text";
import { publicLocaleFor } from "@/lib/public-locale";
import type { Webinar } from "@/types/db";

type MetadataFields = Pick<
  Webinar,
  "title" | "capture_title" | "description" | "capture_image_url" | "language"
>;

/** Texto puro para a prévia: sem o **negrito** do painel e sem quebras. */
function plain(text: string | null | undefined): string {
  return (text ?? "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max * 0.6 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

/**
 * WhatsApp, Instagram e Facebook só leem imagem com URL absoluta. As imagens
 * enviadas pelo painel moram em `/img/...` no próprio domínio, então montamos a
 * origem a partir do host que recebeu a requisição — o mesmo que o lead abriu.
 */
async function absoluteUrl(url: string | null | undefined): Promise<string | null> {
  const value = url?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (!value.startsWith("/")) return null;

  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  if (!host) return null;
  const proto = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "http" ? "http" : "https";
  try {
    return new URL(value, `${proto}://${host}`).toString();
  } catch {
    return null;
  }
}

/**
 * Título, descrição e imagem da prévia do link de um webinar — o que aparece
 * quando a URL é colada no WhatsApp/Instagram ou usada num anúncio.
 *
 * `indexable: false` nas páginas que não são de captura: a sala, o link
 * pessoal (/watch, que carrega o token do inscrito) e o obrigado não devem
 * aparecer no Google. A prévia continua funcionando nelas.
 */
export async function webinarMetadata(
  webinar: MetadataFields | null | undefined,
  { indexable }: { indexable: boolean }
): Promise<Metadata> {
  const robots = indexable ? undefined : { index: false, follow: false };
  if (!webinar) return { robots };

  const title = displayTitle(webinar.title);
  const headline = plain(webinar.capture_title);
  const firstParagraph = plain(paragraphs(webinar.description ?? "")[0]);
  const description = clip(firstParagraph || headline || title, 200) || undefined;
  const image = await absoluteUrl(webinar.capture_image_url);
  const locale = publicLocaleFor(webinar.language) === "es" ? "es_ES" : "pt_BR";

  return {
    title,
    description,
    robots,
    openGraph: {
      type: "website",
      title,
      description,
      locale,
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}
