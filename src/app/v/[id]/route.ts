import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BUCKET = "webinar-videos";

/** Validade mínima do link assinado — sobra para a aula inteira mais folga. */
const MIN_SIGNED_SECONDS = 6 * 60 * 60;
const SIGNED_MARGIN_SECONDS = 3 * 60 * 60;
/** Quanto tempo a mesma URL assinada é reaproveitada entre espectadores. */
const REUSE_MS = 10 * 60 * 1000;

type CachedUrl = { url: string; path: string; reuseUntil: number };

/**
 * Cache por instância: numa live com centenas de pessoas entrando ao mesmo
 * tempo, assinamos o vídeo uma vez a cada 10 min em vez de uma vez por pessoa.
 */
const signedUrls = new Map<string, CachedUrl>();

/**
 * Vídeo enviado pelo painel (upload próprio, bucket privado).
 *
 * Antes, cada byte assistido passava por esta função: o servidor baixava do
 * Storage e repassava ao espectador — custo de banda e de tempo de função na
 * Vercel, e um intermediário a mais para engasgar no 4G. Agora respondemos com
 * um redirecionamento para uma URL assinada do próprio Storage: o navegador
 * busca o vídeo (e cada trecho pedido por Range) direto do CDN do Supabase.
 *
 * Se a assinatura falhar, cai no streaming antigo — a aula nunca fica sem vídeo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = supabaseAdmin();
  const { data: w } = await supabase
    .from("webinars")
    .select("video_path, duration_seconds")
    .eq("id", id)
    .maybeSingle<{ video_path: string | null; duration_seconds: number | null }>();

  if (!w?.video_path) return new Response("Vídeo não encontrado", { status: 404 });

  const now = Date.now();
  const cached = signedUrls.get(id);
  if (cached && cached.path === w.video_path && cached.reuseUntil > now) {
    return redirectTo(cached.url);
  }

  const expiresIn = Math.max(MIN_SIGNED_SECONDS, (w.duration_seconds ?? 0) + SIGNED_MARGIN_SECONDS);
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrl(w.video_path, expiresIn);
  if (signed?.signedUrl) {
    signedUrls.set(id, { url: signed.signedUrl, path: w.video_path, reuseUntil: now + REUSE_MS });
    return redirectTo(signed.signedUrl);
  }

  return streamFromStorage(request, w.video_path);
}

function redirectTo(url: string) {
  return new Response(null, {
    status: 302,
    headers: {
      location: url,
      // O navegador pode repetir o mesmo redirecionamento nos pedidos de Range
      // seguintes sem voltar aqui; o link assinado vale por horas.
      "cache-control": "private, max-age=300",
    },
  });
}

/** Caminho antigo: o servidor baixa do Storage e repassa (com Range). */
async function streamFromStorage(request: Request, videoPath: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const objectUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/${BUCKET}/${videoPath}`;
  const range = request.headers.get("range");

  const upstream = await fetch(objectUrl, {
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      ...(range ? { Range: range } : {}),
    },
    cache: "no-store",
  });

  if (!upstream.ok && upstream.status !== 206) {
    return new Response("Falha ao carregar o vídeo", { status: upstream.status });
  }

  const headers = new Headers();
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  if (!headers.has("accept-ranges")) headers.set("accept-ranges", "bytes");
  if (!headers.has("content-type")) headers.set("content-type", "video/mp4");
  headers.set("cache-control", "private, max-age=0, no-store");

  return new Response(upstream.body, { status: upstream.status, headers });
}
