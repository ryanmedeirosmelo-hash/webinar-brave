"use server";

import { z } from "zod";
import { isAdminSession } from "@/lib/admin-auth";
import { previewCodeMatches } from "@/lib/preview-code";
import { supabaseAdmin } from "@/lib/supabase/server";
import { isSessionStart, type SessionShape } from "@/lib/time";
import type { VideoUrlResult } from "@/lib/video-access";
import { playbackUrl } from "@/lib/video-playback";
import type { VideoFields } from "@/lib/video-source";
import {
  isWithinWindow,
  previewVideoWindow,
  sessionVideoWindow,
  type VideoWindow,
} from "@/lib/video-window";

/**
 * Única porta por onde o navegador recebe o link do vídeo.
 *
 * Antes a URL do Bunny ia no HTML de toda sala — inclusive na contagem e na
 * página de cadastro semanal antes do cadastro — e servia para sempre. Agora o
 * player pede aqui quando a aula começa; o servidor confere o acesso e o
 * horário e devolve um link assinado que vence pouco depois do fim da sessão.
 */

const access = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("registration"), token: z.uuid() }),
  z.object({
    kind: z.literal("room"),
    webinarId: z.uuid(),
    sessionStartIso: z.iso.datetime({ offset: true }),
  }),
  z.object({ kind: z.literal("preview"), slug: z.string().min(1).max(200), code: z.string().min(16).max(128) }),
  z.object({ kind: z.literal("draft"), webinarId: z.uuid() }),
]);

type VideoWebinar = SessionShape &
  VideoFields & {
    id: string;
    status: string;
    resume_progress_enabled: boolean;
  };

const VIDEO_WEBINAR_COLUMNS =
  "id, status, type, timezone, start_at, duration_seconds, available_times, jit_interval_minutes, " +
  "recurrence_enabled, recurrence_freq, recurrence_days, resume_progress_enabled, " +
  "video_url, video_provider, video_external_url";

const NOT_LIVE: VideoUrlResult = { ok: false, reason: "not_live" };
const UNAVAILABLE: VideoUrlResult = { ok: false, reason: "unavailable" };

function grant(webinar: VideoWebinar, window: VideoWindow): VideoUrlResult {
  if (!isWithinWindow(window)) return NOT_LIVE;
  const url = playbackUrl(webinar, window.closesAtMs);
  return url ? { ok: true, url, expiresAtMs: window.closesAtMs } : UNAVAILABLE;
}

async function webinarById(id: string): Promise<VideoWebinar | null> {
  const { data } = await supabaseAdmin()
    .from("webinars")
    .select(VIDEO_WEBINAR_COLUMNS)
    .eq("id", id)
    .maybeSingle<VideoWebinar>();
  return data ?? null;
}

export async function getVideoUrl(input: unknown): Promise<VideoUrlResult> {
  const parsed = access.safeParse(input);
  if (!parsed.success) return UNAVAILABLE;
  const request = parsed.data;
  const db = supabaseAdmin();

  if (request.kind === "registration") {
    const { data: registration } = await db
      .from("registrations")
      .select("webinar_id, scheduled_start_at")
      .eq("access_token", request.token)
      .maybeSingle<{ webinar_id: string; scheduled_start_at: string }>();
    if (!registration) return UNAVAILABLE;
    const webinar = await webinarById(registration.webinar_id);
    if (!webinar || webinar.status !== "active") return UNAVAILABLE;
    const startMs = Date.parse(registration.scheduled_start_at);
    return grant(webinar, sessionVideoWindow(startMs, webinar.duration_seconds, webinar.resume_progress_enabled));
  }

  if (request.kind === "room") {
    const webinar = await webinarById(request.webinarId);
    if (!webinar || webinar.status !== "active") return UNAVAILABLE;
    const startMs = Date.parse(request.sessionStartIso);
    // A sala pública informa o início da própria sessão; só vale se for um
    // horário real deste webinar (ou a data fixa do webinar único).
    const fixedStart = webinar.start_at ? Date.parse(webinar.start_at) : NaN;
    if (!isSessionStart(webinar, startMs) && startMs !== fixedStart) return NOT_LIVE;
    return grant(webinar, sessionVideoWindow(startMs, webinar.duration_seconds, webinar.resume_progress_enabled));
  }

  if (request.kind === "preview") {
    const { data: webinar, error } = await db
      .from("webinars")
      .select(`${VIDEO_WEBINAR_COLUMNS}, preview_code`)
      .eq("slug", request.slug)
      .in("status", ["active", "draft"])
      .maybeSingle<VideoWebinar & { preview_code: string | null }>();
    if (error || !webinar || !previewCodeMatches(webinar.preview_code, request.code)) return UNAVAILABLE;
    return grant(webinar, previewVideoWindow(webinar.duration_seconds));
  }

  if (!(await isAdminSession())) return UNAVAILABLE;
  const webinar = await webinarById(request.webinarId);
  if (!webinar) return UNAVAILABLE;
  return grant(webinar, previewVideoWindow(webinar.duration_seconds));
}
