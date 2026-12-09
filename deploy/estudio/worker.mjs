import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { instagramControl } from "./controls.mjs";
import { prepareLive } from "./prepare.mjs";
import { inspectVideo, instagramDestination, startEncoder } from "./media.mjs";

const instagram = "https://www.instagram.com/";
const profile = process.env.ESTUDIO_PROFILE_DIR || "/profile";
const workerToken = process.env.ESTUDIO_WORKER_TOKEN;
const api = new URL("/api/estudio/worker", process.env.ESTUDIO_WEBINAR_URL);
if (api.protocol !== "https:" || (workerToken?.length ?? 0) < 32 || !process.env.ESTUDIO_STREAM_KEY_NAME) {
  throw new Error("Configure a URL HTTPS, o token do worker e o nome da chave permanente.");
}
const target = instagramDestination(process.env.ESTUDIO_RTMPS_URL, process.env.ESTUDIO_STREAM_KEY);

async function call(body) {
  const response = await fetch(api, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: "Bearer " + workerToken, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (response.status === 409) return { obsolete: true };
  if (!response.ok) throw new Error("API do Estúdio indisponível.");
  return response.json();
}

async function report(job, result) {
  while (true) {
    try {
      await call({ action: "result", id: job.id, token: job.token, ...result });
      return;
    } catch {
      console.warn("Não foi possível gravar o resultado. Nova tentativa em 10 segundos.");
      await sleep(10000);
    }
  }
}

function within(promise, milliseconds, message) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), milliseconds);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function stream(page, job) {
  const directory = await mkdtemp(join(tmpdir(), "estudio-"));
  let encoder;
  let startCouldHaveClicked = false;
  let message = "Falha ao baixar ou ler o vídeo.";
  const control = (action, details) => page.evaluate(instagramControl, { action, details });
  try {
    const path = join(directory, "video.mp4");
    const video = await fetch(job.videoUrl, { signal: AbortSignal.timeout(900000) });
    if (!video.ok || !video.body) throw new Error(message);
    await pipeline(video.body, createWriteStream(path, { mode: 0o600 }));
    const info = await inspectVideo(path);

    message = "O Instagram não abriu o Live Producer. Confira a sessão da VPS.";
    await page.goto(instagram, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (/^\/(accounts\/login|challenge|checkpoint)(\/|$)/.test(new URL(page.url()).pathname)) {
      return { status: "attention", message: "O Instagram pediu que você renove a sessão do navegador na VPS." };
    }
    const prepared = await page.evaluate(prepareLive, {
      title: job.title, keyName: process.env.ESTUDIO_STREAM_KEY_NAME, audience: job.audience,
    });
    if (prepared !== "ready") {
      if (["key-missing", "key-not-listed"].includes(prepared)) message = "Chave permanente não encontrada no Live Producer.";
      throw new Error(message);
    }

    message = "Não foi possível enviar a prévia ao Instagram.";
    const preview = Promise.withResolvers();
    const playback = Promise.withResolvers();
    encoder = startEncoder({ path, info, target, onProgress(progress) {
      if (progress.outputTime > 0) preview.resolve();
      if (progress.contentEnded) playback.resolve();
    } });
    const signalLost = encoder.done.then(() => { throw new Error("O sinal de vídeo foi encerrado."); });
    void signalLost.catch(() => {});
    await within(Promise.race([preview.promise, signalLost]), 30000, message);

    message = "O Instagram não confirmou o início da live. Confira a sessão da VPS.";
    startCouldHaveClicked = true;
    let started = await control("start", { audience: job.audience });
    if (started === "start-disabled") started = await control("start", { audience: job.audience });
    if (started !== "live") {
      startCouldHaveClicked = !["start-disabled", "start-blocked", "start-ambiguous", "start-audience-changed", "unavailable"].includes(started);
      throw new Error(message);
    }

    message = "A live foi interrompida antes do fim do vídeo.";
    const notes = [];
    if (job.link && await control("link", { value: job.link, title: job.linkTitle }) !== "applied") {
      notes.push("Link não confirmado.");
    }
    if (job.comment && await control("comment", { value: job.comment }) !== "applied") {
      notes.push("Comentário fixado não confirmado.");
    }
    encoder.play();
    await within(Promise.race([playback.promise, signalLost]), (info.duration + 120) * 1000, message);

    message = "O Instagram não confirmou o encerramento ou o fechamento da tela.";
    if (await control("end", { discardRecording: true }) !== "ended") {
      return { status: "attention", message };
    }
    return { status: "finished", message: ["Live encerrada.", ...notes].join(" ") };
  } catch {
    if (startCouldHaveClicked) {
      const ended = await control("end", { discardRecording: true }).catch(() => "unconfirmed");
      if (ended !== "ended") return { status: "attention", message };
    }
    return { status: "failed", message };
  } finally {
    await encoder?.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

const context = await chromium.launchPersistentContext(profile, {
  headless: false, viewport: { width: 1440, height: 1000 },
});
context.on("close", () => process.exit(1));
const page = context.pages()[0] ?? await context.newPage();
page.on("crash", () => process.exit(1));

while (true) {
  try {
    const { job } = await call({ action: "claim" });
    if (job) {
      console.log("Preparando uma live agendada.");
      const result = await stream(page, job);
      await report(job, result);
      console.log("Resultado da live:", result.status);
    }
  } catch {
    console.warn("Não foi possível consultar ou executar a fila.");
  }
  await sleep(5000);
}
