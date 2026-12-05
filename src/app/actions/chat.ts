"use server";

import { supabaseAdmin } from "@/lib/supabase/server";
import { z } from "zod";

const submission = z.object({
  webinarId: z.uuid(),
  registrationToken: z.string().max(512).nullish(),
  sessionStart: z.iso.datetime({ offset: true }),
  name: z.string().trim().min(1).max(100),
  message: z.string().trim().min(1).max(200),
  elapsed: z.number().int().nonnegative(),
});

export async function captureChatMessage(input: z.input<typeof submission>) {
  const parsed = submission.safeParse(input);
  if (!parsed.success) return { ok: false };
  const p = parsed.data;
  const db = supabaseAdmin();
  const { data: webinar, error } = await db.from("webinars")
    .select("id, status, chat_capture_enabled, duration_seconds").eq("id", p.webinarId).maybeSingle();
  if (error || !webinar || webinar.status !== "active") return { ok: false };
  if (!webinar.chat_capture_enabled) return { ok: true };
  let name = p.name;
  let sessionStart = p.sessionStart;
  if (p.registrationToken) {
    const { data: registration } = await db.from("registrations").select("name, scheduled_start_at")
      .eq("webinar_id", p.webinarId).eq("access_token", p.registrationToken).maybeSingle();
    if (!registration) return { ok: false };
    name = registration.name?.trim().slice(0, 100) || name;
    sessionStart = registration.scheduled_start_at;
  }
  const age = (Date.now() - Date.parse(sessionStart)) / 1000;
  if (!Number.isFinite(age) || age < -5 || age > webinar.duration_seconds + 30 || p.elapsed > webinar.duration_seconds) return { ok: false };
  const { error: insertError } = await db.from("captured_chat_messages").insert({
    webinar_id: p.webinarId, session_start: sessionStart,
    at_seconds: p.elapsed, author_name: name, message: p.message,
  });
  return { ok: !insertError };
}
