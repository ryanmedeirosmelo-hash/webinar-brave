import { randomBytes, timingSafeEqual } from "node:crypto";

/** 128 bits em hexadecimal: impossível de adivinhar por tentativa. */
export function newPreviewCode(): string {
  return randomBytes(16).toString("hex");
}

/** Compara em tempo constante; código ausente ou curto nunca libera o preview. */
export function previewCodeMatches(
  expected: string | null | undefined,
  received: string | null | undefined
): boolean {
  if (!expected || !received || expected.length < 16) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
