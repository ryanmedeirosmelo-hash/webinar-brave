/**
 * Quando o servidor entrega o link do vídeo de uma sessão.
 *
 * O link deixa de ir no HTML da página: o player pede ao servidor só quando a
 * aula está para começar ou já está no ar, e recebe um link assinado que vence
 * logo depois do fim. Assim o `.m3u8` copiado da aba Network ou compartilhado
 * num grupo para de funcionar quando a aula acaba.
 */

/** O player pede o vídeo 60s antes do início; a folga cobre relógio adiantado. */
export const VIDEO_LEAD_SECONDS = 120;

/** Depois do fim previsto: cobre travadas de rede e quem entrou no último minuto. */
export const VIDEO_GRACE_SECONDS = 30 * 60;

/**
 * Webinars com "continuidade individual" deixam a pessoa voltar do ponto em que
 * parou mesmo depois do horário da turma. Para eles a janela é de 24h após o
 * início da sessão, em vez de terminar com a aula.
 */
export const RESUME_WINDOW_SECONDS = 24 * 60 * 60;

/** Preview e rascunho do painel: tempo para revisar a aula inteira com calma. */
export const PREVIEW_MIN_SECONDS = 2 * 60 * 60;

export type VideoWindow = { opensAtMs: number; closesAtMs: number };

/** Janela em que a sessão que começa em `startMs` pode receber o vídeo. */
export function sessionVideoWindow(
  startMs: number,
  durationSeconds: number,
  resumeProgressEnabled: boolean
): VideoWindow {
  const duration = Math.max(0, durationSeconds || 0);
  const liveSeconds = duration + VIDEO_GRACE_SECONDS;
  const openSeconds = resumeProgressEnabled ? Math.max(RESUME_WINDOW_SECONDS, liveSeconds) : liveSeconds;
  return {
    opensAtMs: startMs - VIDEO_LEAD_SECONDS * 1000,
    closesAtMs: startMs + openSeconds * 1000,
  };
}

export function isWithinWindow(window: VideoWindow, nowMs = Date.now()): boolean {
  return nowMs >= window.opensAtMs && nowMs < window.closesAtMs;
}

/** Janela do preview/rascunho: começa agora e cobre a aula inteira. */
export function previewVideoWindow(durationSeconds: number, nowMs = Date.now()): VideoWindow {
  const seconds = Math.max(PREVIEW_MIN_SECONDS, Math.max(0, durationSeconds || 0) + VIDEO_GRACE_SECONDS);
  return { opensAtMs: nowMs, closesAtMs: nowMs + seconds * 1000 };
}
