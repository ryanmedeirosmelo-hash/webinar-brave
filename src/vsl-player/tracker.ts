// Coleta: agrupa eventos, envia em lotes e reenvia o que falhar. Nunca interrompe o vídeo.
export type EventType = "viewed" | "started" | "paused" | "finished" | "clicked" | "progress";
type Queued = { id: string; type: EventType; position: number; at: number };

const FLUSH_MS = 10_000;
const SESSION_MS = 30 * 60_000;
const MAX_QUEUE = 200;
const MAX_BATCH = 50;

export const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(key, value); } catch { /* armazenamento bloqueado: vale só nesta página */ }
  },
  remove(key: string) {
    try { localStorage.removeItem(key); } catch { /* idem */ }
  },
};

/** crypto.randomUUID não existe em páginas http. */
function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function deviceId(): string {
  const saved = store.get("vsl:device");
  if (saved && UUID.test(saved)) return saved;
  const id = uuid();
  store.set("vsl:device", id);
  return id;
}

function sessionId(): string {
  const [id, last] = (store.get("vsl:session") ?? "").split("|");
  return UUID.test(id) && Date.now() - Number(last) < SESSION_MS ? id : uuid();
}

function urlParams(): Record<string, string> {
  const out: Record<string, string> = {};
  let count = 0;
  new URLSearchParams(location.search).forEach((value, key) => {
    if (!value || key.length > 64 || count >= 60) return;
    if (!(key in out)) count++;
    out[key] = value.slice(0, 200);
  });
  return out;
}

export class Tracker {
  private queue: Queued[] = [];
  private sending = false;
  private failures = 0;
  private retryAt = 0;
  private readonly device = deviceId();
  readonly session = sessionId();
  private readonly params = urlParams();
  private readonly timer: number;

  constructor(
    private readonly endpoint: string,
    private readonly player: string,
    /** Posição a registrar enquanto o vídeo toca; null = nada novo. */
    private readonly progress: () => number | null,
  ) {
    this.touch();
    this.timer = window.setInterval(() => this.flush(), FLUSH_MS);
    addEventListener("pagehide", this.leave);
    document.addEventListener("visibilitychange", this.hide);
  }

  track(type: EventType, position: number) {
    this.queue.push({ id: uuid(), type, position: Math.max(0, Math.floor(position)), at: Date.now() });
    while (this.queue.length > MAX_QUEUE) {
      // Progresso é cumulativo: descartar um antigo não perde informação.
      const old = this.queue.findIndex((e) => e.type === "progress");
      this.queue.splice(Math.max(old, 0), 1);
    }
  }

  flush(leaving = false) {
    const position = this.progress();
    if (position !== null) this.track("progress", position);
    if (!this.queue.length) return;
    this.touch();
    if (leaving) this.beacon();
    else if (Date.now() >= this.retryAt) void this.send();
  }

  stop() {
    this.flush(true);
    clearInterval(this.timer);
    removeEventListener("pagehide", this.leave);
    document.removeEventListener("visibilitychange", this.hide);
  }

  private readonly leave = () => this.flush(true);
  private readonly hide = () => { if (document.visibilityState === "hidden") this.flush(true); };
  private touch() { store.set("vsl:session", `${this.session}|${Date.now()}`); }

  private body(events: Queued[]): string {
    const now = Date.now();
    return JSON.stringify({
      player: this.player, session: this.session, device: this.device, params: this.params,
      events: events.map(({ at, ...event }) => ({ ...event, age: Math.max(0, now - at) })),
    });
  }

  private beacon() {
    while (this.queue.length) {
      const events = this.queue.splice(0, MAX_BATCH);
      let accepted = false;
      try {
        accepted = navigator.sendBeacon(this.endpoint, new Blob([this.body(events)], { type: "text/plain" }));
      } catch { /* bloqueado por extensão: fica na fila */ }
      if (!accepted) {
        this.queue.unshift(...events);
        return;
      }
    }
  }

  private async send() {
    if (this.sending) return;
    this.sending = true;
    const events = this.queue.splice(0, MAX_BATCH);
    try {
      const response = await fetch(this.endpoint, {
        method: "POST", body: this.body(events), headers: { "Content-Type": "text/plain" },
        keepalive: true, credentials: "omit",
      });
      // 4xx não muda se for reenviado (domínio fora da lista, por exemplo); 429 e 5xx mudam.
      if (response.status >= 500 || response.status === 429) throw new Error(String(response.status));
      this.failures = 0;
    } catch {
      this.queue.unshift(...events);
      this.failures++;
      this.retryAt = Date.now() + Math.min(FLUSH_MS * 2 ** (this.failures - 1), 120_000) - 500;
    } finally {
      this.sending = false;
    }
    if (!this.failures && this.queue.length) void this.send();
  }
}
