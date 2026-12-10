export const ESTUDIO_BUCKET = "estudio-lives";
export const ESTUDIO_TABLE = "estudio_live_jobs";
export const videoPath = /^videos\/[0-9a-f-]{36}\.(mp4|mov)$/;

export function studioEnabled() {
  return process.env.ESTUDIO_LIVES_ENABLED === "true";
}

export function studioPublicEnabled() {
  return process.env.ESTUDIO_ALLOW_PUBLIC === "true";
}

export const liveExecutors = ["vps", "chrome"] as const;
export type LiveExecutor = (typeof liveExecutors)[number];
