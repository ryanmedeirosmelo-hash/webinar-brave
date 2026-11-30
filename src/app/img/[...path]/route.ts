import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";

const BUCKET = "webinar-images";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  const key = path.join("/");
  // Chave no formato do upload do painel (<webinar>/<timestamp>.<ext>): nome
  // novo a cada envio, nunca sobrescrito — pode ficar em cache para sempre.
  const uniqueUpload = /^[^/]+\/\d{10,}\.[a-z0-9]+$/i.test(key);

  const { data, error } = await supabaseAdmin().storage.from(BUCKET).download(key);
  if (error || !data) return new Response("Imagem não encontrada", { status: 404 });

  return new Response(data, {
    headers: {
      "content-type": data.type || "image/png",
      // Upload do painel: cache permanente no navegador e no CDN. Outros
      // caminhos (arquivo trocado direto no Storage com o mesmo nome) ficam
      // com 1h, para a troca aparecer. Antes, sem s-maxage, toda visita
      // chamava a função e baixava do Storage.
      "cache-control": uniqueUpload
        ? "public, max-age=31536000, s-maxage=31536000, immutable"
        : "public, max-age=3600, s-maxage=3600",
    },
  });
}
