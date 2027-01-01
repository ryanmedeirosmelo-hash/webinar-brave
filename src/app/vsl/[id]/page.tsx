import type { Metadata } from "next";
import { createElement } from "react";

export const metadata: Metadata = { title: "Prévia da VSL", robots: { index: false, follow: false } };

/** Prévia pública para enviar a alguém antes de publicar. Não entra nas métricas. */
export default async function VslPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="grid min-h-screen place-items-center bg-black p-4">
      <div className="w-full max-w-4xl">{createElement("vsl-player", { id: `vsl-${id.replace(/[^0-9a-f]/g, "").slice(0, 24)}`, "data-preview": "" })}</div>
      <script src="/vsl/player.js" async />
    </main>
  );
}
