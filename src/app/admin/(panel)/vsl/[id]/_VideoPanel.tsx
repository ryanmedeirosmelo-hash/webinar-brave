"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Upload } from "tus-js-client";
import { formatClock } from "@/lib/vsl/settings";
import { checkVideo, saveHlsLink, startUpload } from "../actions";
import { input, primary, secondary } from "../_ui";

/** Lê duração e proporção de uma playlist HLS tocando-a fora da tela. */
async function probe(url: string): Promise<{ duration: number; aspect: number }> {
  const video = document.createElement("video");
  video.muted = true;
  const { default: Hls } = await import("hls.js");
  const hls = Hls.isSupported() ? new Hls() : null;
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(new Error("Não foi possível abrir este vídeo. Confira o link e se ele é público."));
      const timer = setTimeout(fail, 20_000);
      video.onloadedmetadata = () => {
        clearTimeout(timer);
        if (Number.isFinite(video.duration) && video.videoHeight) resolve({ duration: video.duration, aspect: video.videoWidth / video.videoHeight });
        else fail();
      };
      video.onerror = fail;
      if (hls) {
        hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else video.src = url;
    });
  } finally {
    hls?.destroy();
    video.removeAttribute("src");
  }
}

export function VideoPanel({ id, status, duration, locked, missing }: {
  id: string; status: string; duration: number; locked: boolean; missing: string[];
}) {
  const router = useRouter();
  const [sent, setSent] = useState<number | null>(null);
  const [encoding, setEncoding] = useState<number | null>(status === "processing" ? 0 : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = useRef<Upload | null>(null);

  useEffect(() => () => { void upload.current?.abort(); }, []);

  // Fechar a aba no meio do envio perderia o progresso sem aviso.
  useEffect(() => {
    if (sent === null) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [sent]);

  const polling = encoding !== null;
  useEffect(() => {
    if (!polling) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const result = await checkVideo(id).catch(() => null);
      if (!active) return;
      if (result?.ok && result.state !== "processing") {
        setEncoding(null);
        if (result.state === "failed") setError("O Bunny não conseguiu processar este arquivo. Exporte em MP4 (H.264) e envie de novo.");
        router.refresh();
        return;
      }
      if (result?.ok) { setError(""); setEncoding(result.progress); }
      else setError(result?.error ?? "Sem conexão. Tentando de novo…");
      timer = setTimeout(check, 5000);
    };
    void check();
    return () => { active = false; clearTimeout(timer); };
  }, [polling, id, router]);

  async function send(file: File) {
    setError("");
    if (!file.type.startsWith("video/")) return setError("Escolha um arquivo de vídeo.");
    setSent(0);
    const started = await startUpload(id).catch(() => null);
    if (!started?.ok) {
      setSent(null);
      return setError(started?.error ?? "Não foi possível iniciar o envio. Tente de novo.");
    }
    upload.current = new Upload(file, {
      ...started.upload, chunkSize: 16 * 1024 * 1024, retryDelays: [0, 3000, 5000, 10_000, 20_000, 60_000],
      metadata: { filetype: file.type, title: file.name },
      onProgress: (done, total) => setSent(Math.floor((done / total) * 100)),
      onError: () => { setSent(null); setError("O envio foi interrompido. Escolha o arquivo de novo para reenviar."); },
      onSuccess: () => { setSent(null); setEncoding(0); },
    });
    upload.current.start();
  }

  async function submitLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = String(new FormData(event.currentTarget).get("link")).trim();
    setError("");
    setBusy(true);
    try {
      const info = await probe(url);
      const result = await saveHlsLink(id, url, info.duration, info.aspect);
      if (!result.ok) throw new Error(result.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível usar este link.");
    } finally {
      setBusy(false);
    }
  }

  const working = sent !== null || polling;
  const ready = status === "ready";
  const form = <div className="space-y-5">
    {missing.length > 0 ? (
      <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm leading-6 text-amber-200">Para enviar vídeos por aqui, falta configurar no servidor: <code className="break-all">{missing.join(", ")}</code>. Enquanto isso, use um link HLS.</p>
    ) : (
      <label className={`${ready ? secondary : primary} inline-block cursor-pointer focus-within:ring-2 focus-within:ring-white`}>
        {status === "uploading" ? "Escolher o vídeo de novo" : "Escolher vídeo"}
        <input type="file" accept="video/*" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void send(file); }} />
      </label>
    )}
    <details open={missing.length > 0}>
      <summary className="cursor-pointer text-sm text-slate-400">Usar um link HLS (.m3u8)</summary>
      <form onSubmit={submitLink} className="mt-3 flex flex-wrap gap-3">
        <input name="link" type="url" required aria-label="Link HLS" placeholder="https://…/playlist.m3u8" className={`${input} min-w-0 flex-1 basis-60`} />
        <button disabled={busy} className={secondary}>{busy ? "Lendo o vídeo…" : "Usar link"}</button>
      </form>
    </details>
  </div>;

  return <div aria-live="polite">
    {working ? <div>
      <p className="mb-2 text-sm text-slate-300">{sent !== null ? `Enviando: ${sent}%. Mantenha esta aba aberta.` : `Processando no Bunny: ${encoding}%. Você pode sair desta tela e voltar depois.`}</p>
      <progress max={100} value={sent ?? encoding ?? 0} aria-label="Andamento" className="h-2 w-full accent-[#cbad78]" />
    </div> : locked ? <p className="text-sm text-slate-400">Duração: {formatClock(duration)}. Esta VSL já tem audiência, então o vídeo não pode ser trocado: isso misturaria durações no mesmo histórico. Para outra versão, crie uma nova VSL.</p>
      : ready ? <details><summary className="cursor-pointer text-sm text-slate-400">Duração: {formatClock(duration)}. Trocar vídeo</summary><div className="mt-4">{form}</div></details>
        : form}
    {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
  </div>;
}
