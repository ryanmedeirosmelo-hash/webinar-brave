import { z } from "zod";

const flag = (value: boolean) => z.boolean().default(value);

export const settingsSchema = z.object({
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#7C3AED"),
  autoplay: flag(true),
  inviteTitle: z.string().trim().max(80).default("Seu vídeo já começou"),
  inviteSubtitle: z.string().trim().max(80).default("Clique para ouvir"),
  invitePosition: z.enum(["center", "top", "bottom"]).default("center"),
  resume: flag(true),
  controls: z.object({
    play: flag(true), progress: flag(false), time: flag(false),
    volume: flag(true), speed: flag(false), fullscreen: flag(true),
  }).prefault({}),
});
export type VslSettings = z.infer<typeof settingsSchema>;

/** Configuração salva, completada com os padrões; um valor estragado não derruba o player. */
export function readSettings(raw: unknown): VslSettings {
  const parsed = settingsSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : settingsSchema.parse({});
}

/** O que a rota de configuração entrega ao player. */
export type VslPublicConfig = {
  id: string; playlist: string; poster: string | null; duration: number; aspect: number; pitch: number; settings: VslSettings;
};

/** "12:30" ou "1:02:30" → segundos. Vazio → 0. Inválido → null. */
export function parseClock(raw: string): number | null {
  const value = raw.trim();
  if (!value) return 0;
  if (!/^\d{1,3}:[0-5]\d(:[0-5]\d)?$/.test(value)) return null;
  return value.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);
}

export function formatClock(total: number): string {
  const s = Math.max(0, Math.floor(total));
  const tail = `${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`;
  return s >= 3600 ? `${Math.floor(s / 3600)}:${tail}` : tail;
}
