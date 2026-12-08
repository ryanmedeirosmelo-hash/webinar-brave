"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { expirePublicContent } from "@/lib/public-content-cache";
import { supabaseAdmin } from "@/lib/supabase/server";
import { ADMIN_COOKIE } from "@/proxy";
import { z } from "zod";

async function requireAdmin() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token || token !== process.env.ADMIN_SESSION_TOKEN) throw new Error("Não autorizado");
}

export async function toggleChatCapture(formData: FormData) {
  await requireAdmin();
  const id = z.uuid().parse(formData.get("webinar_id"));
  const { error } = await supabaseAdmin().from("webinars").update({ chat_capture_enabled: formData.get("enabled") === "true" }).eq("id", id);
  if (error) throw new Error(error.message);
  expirePublicContent();
  revalidatePath(`/admin/webinars/${id}/chat`);
}

export async function importCapturedChat(formData: FormData) {
  await requireAdmin();
  const id = z.uuid().parse(formData.get("webinar_id"));
  const ids = z.array(z.uuid()).max(500).parse(formData.getAll("message_id"));
  if (!ids.length) return;
  const { error } = await supabaseAdmin().rpc("import_captured_chat", { p_webinar: id, p_ids: ids });
  if (error) throw new Error(error.message);
  expirePublicContent();
  revalidatePath(`/admin/webinars/${id}/chat`);
}
