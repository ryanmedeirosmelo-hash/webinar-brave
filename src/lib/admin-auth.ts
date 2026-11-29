import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE } from "@/proxy";

/**
 * Sessão do painel válida? O proxy só protege as PÁGINAS de /admin; cada
 * Server Action também é acessível por POST direto em qualquer rota do site,
 * então toda função exportada de um arquivo "use server" do admin precisa
 * conferir a sessão por conta própria.
 */
export async function isAdminSession(): Promise<boolean> {
  const expected = process.env.ADMIN_SESSION_TOKEN;
  if (!expected) return false;
  const received = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!received) return false;

  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Interrompe a ação e leva ao login quando não há sessão de admin. */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdminSession())) redirect("/admin/login");
}
