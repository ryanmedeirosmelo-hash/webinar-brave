/**
 * Como o player prova que pode receber o vídeo. Nenhum destes valores é a URL
 * do vídeo: o servidor confere o acesso e só então devolve um link assinado e
 * com prazo (src/app/actions/video.ts).
 */
export type VideoAccess =
  /** Link pessoal do inscrito (/watch/<token>, sala do cadastro semanal). */
  | { kind: "registration"; token: string }
  /** Sala pública sem cadastro: vale só durante uma sessão real do webinar. */
  | { kind: "room"; webinarId: string; sessionStartIso: string }
  /** Link de preview do painel: /sala/<slug>?preview=<código>. */
  | { kind: "preview"; slug: string; code: string }
  /** Revisão do painel (/rascunho): exige a sessão de admin. */
  | { kind: "draft"; webinarId: string };

/**
 * O que o navegador pode saber do vídeo ANTES de recebê-lo: se existe, se é
 * HLS (para carregar o hls.js na contagem) e a origem do CDN (pré-conexão).
 * A origem é pública — é o mesmo host que aparece nas requisições do player.
 */
export type VideoHint = {
  available: boolean;
  hls: boolean;
  origin: string | null;
};

export type VideoUrlResult =
  | { ok: true; url: string; expiresAtMs: number }
  | { ok: false; reason: "not_live" | "unavailable" };
