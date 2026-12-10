import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { attachExtensionBridge } from "./extension-bridge.mjs";
import { runWorker } from "./run-worker.mjs";

const host = "127.0.0.1";
const port = 4180;
const directory = join(homedir(), ".config", "webinar-brave-estudio");
const pairingFile = join(directory, "chrome-pairing.json");
let processing = false;

const pairingStore = {
  load() {
    try {
      return JSON.parse(readFileSync(pairingFile, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  },
  save(pairing) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temporary = pairingFile + ".tmp";
    writeFileSync(temporary, JSON.stringify(pairing), { mode: 0o600 });
    renameSync(temporary, pairingFile);
  },
};

const server = createServer((_, response) => { response.writeHead(404).end(); });
const bridge = attachExtensionBridge(server, {
  address: `http://${host}:${port}`,
  canPair: () => !processing,
  pairingStore,
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(port, host, resolve);
});

function issueCode() {
  if (processing) {
    console.log("Aguarde o fim da transmissão antes de parear outra aba.");
    return;
  }
  console.log("Código de pareamento, válido por três minutos:", bridge.newCode().code);
}

const terminal = createInterface({ input: process.stdin });
terminal.on("line", (line) => { if (line.trim().toLowerCase() === "parear") issueCode(); });
console.log("Transmissor do Chrome pronto. Digite parear para gerar um código.");
if (process.stdin.isTTY) issueCode();

await runWorker("ESTUDIO_CHROME_WORKER_TOKEN", () => {
  const connection = bridge.connection();
  if (connection?.version !== "0.4.6") return;
  processing = true;
  return {
    prepare: (details) => bridge.command(connection, "prepare", details),
    control: (action, details) => bridge.command(connection, action, details),
    release: () => { processing = false; },
  };
});
