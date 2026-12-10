"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "tus-js-client";
import type { LiveExecutor } from "@/lib/estudio";
import { changeLive, prepareVideoUpload, releaseLive, saveLive } from "./actions";

export type LiveJob = {
  id: string; title: string; video_path: string; audience: "practice" | "public"; scheduled_at: string;
  executor: LiveExecutor;
  status: "scheduled" | "running" | "attention" | "finished" | "failed" | "cancelled";
  link: string | null; link_title: string | null; comment: string | null; message: string | null;
};

const statuses: Record<LiveJob["status"], string> = {
  scheduled: "Agendada", running: "Em andamento", attention: "Precisa de atenção",
  finished: "Concluída", failed: "Falhou", cancelled: "Cancelada",
};
const field = "mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5";
const button = "rounded-lg border border-slate-700 px-3 py-2 disabled:opacity-50";
const executorNames: Record<LiveExecutor, string> = { vps: "VPS", chrome: "Extensão do Chrome" };
const empty = { title: "", audience: "practice", executor: "vps" as LiveExecutor, at: "", link: "", linkTitle: "", comment: "" };
const formatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Fortaleza",
});

export function LiveStudio({ jobs, allowPublic }: { jobs: LiveJob[]; allowPublic: boolean }) {
  const router = useRouter();
  const [source, setSource] = useState<LiveJob>();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(empty);
  const [file, setFile] = useState<File>();
  const [uploaded, setUploaded] = useState<string>();
  const [fileRevision, setFileRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 10000);
    return () => clearInterval(timer);
  }, [router]);

  function load(job?: LiveJob, edit = false) {
    setEditing(edit);
    setSource(job);
    setFile(undefined);
    setUploaded(undefined);
    setFileRevision((revision) => revision + 1);
    setDraft(job ? {
      title: job.title, audience: job.audience, executor: job.executor, at: edit ? new Date(Date.parse(job.scheduled_at) - 10800000).toISOString().slice(0, 16) : "",
      link: job.link ?? "", linkTitle: job.link_title ?? "", comment: job.comment ?? "",
    } : empty);
  }

  async function perform(action: () => Promise<void>, success: string) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage(success);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!file && !source) {
      setMessage("Selecione um MP4 ou MOV.");
      return;
    }
    if (draft.audience === "public" && !window.confirm("Confirmar a live pública neste horário?")) return;
    await perform(async () => {
      let path = uploaded ?? source?.video_path;
      if (file && !uploaded) {
        const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
        const signed = await prepareVideoUpload(extension);
        await new Promise<void>((resolve, reject) => {
          new Upload(file, {
            endpoint: signed.endpoint, headers: { "x-signature": signed.token },
            chunkSize: 6 * 1024 * 1024, retryDelays: [0, 1000, 3000, 5000],
            metadata: { bucketName: "estudio-lives", objectName: signed.path, contentType: extension === "mov" ? "video/quicktime" : "video/mp4" },
            onProgress: (sent, total) => setMessage(`Enviando vídeo · ${Math.round(sent / total * 100)}%`),
            onError: () => reject(new Error("O upload falhou. Confira o arquivo e o limite do armazenamento.")),
            onSuccess: () => resolve(),
          }).start();
        });
        path = signed.path;
        setUploaded(path);
      }
      await saveLive({ ...draft, id: editing ? source?.id : undefined, path, at: new Date(draft.at + ":00-03:00").toISOString() });
      load();
    }, "Agendamento salvo.");
  }

  return <>
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{editing ? "Editar agendamento" : source ? "Duplicar agendamento" : "Agendar live"}</h2>
        <a href="http://127.0.0.1:4180/parear" target="_blank" rel="noopener noreferrer"
          className={button + " inline-flex min-h-11 items-center"}>
          Gerar código de conexão
        </a>
      </div>
      <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
        <label>Vídeo
          <input key={fileRevision} type="file" accept=".mp4,.mov" className={field}
            onChange={(event) => { setFile(event.target.files?.[0]); setUploaded(undefined); }} />
          {source && !file && <span className="text-sm text-slate-400">Usando o vídeo de {source.title}</span>}
        </label>
        <label>Modo<select className={field} value={draft.audience} onChange={(e) => setDraft({ ...draft, audience: e.target.value })}>
          <option value="practice">Prática</option><option value="public" disabled={!allowPublic}>Público</option>
        </select></label>
        <label>Executar por
          <select className={field} value={draft.executor} aria-describedby="estudio-executor-help"
            onChange={(event) => setDraft({ ...draft, executor: event.target.value === "chrome" ? "chrome" : "vps" })}>
            <option value="vps">VPS</option><option value="chrome">Extensão do Chrome</option>
          </select>
          <span id="estudio-executor-help" className="mt-1 block text-sm text-slate-400">
            {draft.executor === "chrome" ? "Mantenha o Chrome e o transmissor local ligados, com a extensão conectada." : "A VPS executa a live no horário agendado."}
          </span>
        </label>
        <label>Título<input className={field} maxLength={150} required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <label>Link<input className={field} type="url" maxLength={550} value={draft.link} onChange={(e) => setDraft({ ...draft, link: e.target.value })} /></label>
        <label>Título do botão<input className={field} maxLength={30} value={draft.linkTitle} onChange={(e) => setDraft({ ...draft, linkTitle: e.target.value })} /></label>
        <label>Comentário para fixar<input className={field} maxLength={2200} value={draft.comment} onChange={(e) => setDraft({ ...draft, comment: e.target.value })} /></label>
        <label>Data e horário (Fortaleza)<input className={field} type="datetime-local" required value={draft.at} onChange={(e) => setDraft({ ...draft, at: e.target.value })} /></label>
      </fieldset>
      <div className="flex gap-2">
        <button disabled={busy} className="rounded-lg bg-[#cbad78] px-4 py-2 text-slate-950 font-semibold disabled:opacity-50">{editing ? "Salvar alterações" : "Agendar live"}</button>
        {source && <button disabled={busy} type="button" className={button} onClick={() => load()}>Limpar</button>}
      </div>
    </form>
    <p role="status" className="text-sm text-slate-300">{message}</p>
    <h2 className="text-lg font-semibold">Agendamentos</h2>
    {jobs.length === 0 && <p className="text-slate-400">Nenhuma live nesta página.</p>}
    <ul className="space-y-2">
      {jobs.map(job => <li key={job.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="min-w-0 break-words">
          <strong>{job.title}</strong>
          <p className="text-sm text-slate-300">{formatter.format(new Date(job.scheduled_at))} · {job.audience === "public" ? "Público" : "Prática"} · {executorNames[job.executor]} · {statuses[job.status]}</p>
          {job.message && <p className="text-sm text-slate-400">{job.message}</p>}
        </div>
        <details className="relative shrink-0" onClick={(event) => {
          if (event.target instanceof HTMLButtonElement) event.currentTarget.open = false;
        }}>
          <summary aria-label={`Ações de ${job.title}`} className={button + " cursor-pointer list-none"}>⋯</summary>
          <div className="absolute z-10 right-0 top-full mt-1 grid min-w-32 gap-1 rounded-lg border border-slate-700 bg-slate-950 p-1">
            {job.status === "scheduled" && <button disabled={busy} type="button" className={button} onClick={() => load(job, true)}>Editar</button>}
            <button disabled={busy} type="button" className={button} onClick={() => load(job)}>Duplicar</button>
            {job.status === "attention" && <button disabled={busy} type="button" className={button} onClick={() => {
              if (window.confirm("Você conferiu no Instagram que esta live está encerrada?")) void perform(() => releaseLive(job.id, true), "Fila liberada.");
            }}>Liberar fila</button>}
            {job.status === "scheduled" && <>
              <button disabled={busy} type="button" className={button} onClick={() => {
                if (window.confirm(job.audience === "public" ? "Transmitir para seus seguidores agora?" : "Transmitir em Prática agora?")) void perform(() => changeLive(job.id, "transmit", true), "A live entrou na fila de execução.");
              }}>Transmitir</button>
              <button disabled={busy} type="button" className={button} onClick={() => {
                if (window.confirm("Cancelar este agendamento?")) void perform(() => changeLive(job.id, "cancel", false), "Live cancelada.");
              }}>Cancelar</button>
            </>}
          </div>
        </details>
      </li>)}
    </ul>
  </>;
}
