// <vsl-player id="vsl-PLAYER_ID">: player de VSL que roda em qualquer página.
import type HlsType from "hls.js";
import type { VslPublicConfig } from "../lib/vsl/settings";
import { checkoutUrl, conversionKey } from "./checkout";
import { CSS } from "./style";
import { store, Tracker } from "./tracker";

const BASE = new URL(".", (document.currentScript as HTMLScriptElement | null)?.src ?? location.href).href;
const API = new URL("/api/vsl/", BASE).href;
const SPEEDS = [1, 1.25, 1.5, 1.75, 2];
/** Só oferece continuar depois deste ponto e antes deste mesmo tanto do fim. */
const RESUME_MARGIN = 10;

const ICON = {
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>',
  sound: '<path d="M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/>',
  muted: '<path d="M3 9v6h4l5 5V4L7 9zm18.5.9L20 8.5l-2.5 2.4L15 8.5l-1.5 1.4L16 12.3l-2.5 2.4 1.5 1.4 2.5-2.4 2.5 2.4 1.5-1.4-2.5-2.4z"/>',
  full: '<path d="M5 5h6v2H7v4H5zm8 0h6v6h-2V7h-4zM5 13h2v4h4v2H5zm12 0h2v6h-6v-2h4z"/>',
};
const svg = (name: keyof typeof ICON) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

let hlsScript: Promise<typeof HlsType> | null = null;
/** Script comum em vez de import(): módulos de outra origem exigiriam CORS no arquivo. */
function loadHls(): Promise<typeof HlsType> {
  hlsScript ??= new Promise<typeof HlsType>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = BASE + "hls.js";
    script.onload = () => {
      const loaded = (window as unknown as { __vslHls?: { default: typeof HlsType } }).__vslHls;
      if (loaded) resolve(loaded.default);
      else reject(new Error("hls.js"));
    };
    script.onerror = () => { hlsScript = null; script.remove(); reject(new Error("hls.js")); };
    document.head.append(script);
  });
  return hlsScript;
}

const clock = (total: number) => {
  const s = Math.max(0, Math.floor(total || 0));
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};

/** Texto preto ou branco, o que for legível sobre a cor escolhida. */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, label?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (label) node.setAttribute("aria-label", label);
  if (node instanceof HTMLButtonElement) node.type = "button";
  return node;
}

/** Checkouts cujos links na página contam como clique mesmo sem marcação. */
const CHECKOUT_HOSTS = ["pay.hotmart.com"];
type Timed = { at: number | "pitch"; keep: boolean };

/** Players desta página que registram métricas; o último a tocar recebe os cliques da página. */
const players = new Set<VslPlayer>();
let latest: VslPlayer | null = null;
const setLatest = (player: VslPlayer) => { latest = player; };

/** Um único ouvinte no documento alcança também links que a página inserir depois. */
function onPageClick(event: MouseEvent) {
  if (event.type === "auxclick" && event.button !== 1) return;
  const path = event.composedPath().filter((n): n is Element => n instanceof Element);
  if (path.some((n) => n.classList.contains("vsl-ignore"))) return;
  const link = path.find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement && n.hasAttribute("href"));
  const web = !!link && /^https?:$/.test(link.protocol);
  const inside = path.find((n): n is VslPlayer => n instanceof VslPlayer);
  const ours = !!inside && !!link?.classList.contains("cta");
  const marked = path.some((n) => n.classList.contains("vsl-click"));
  if (!ours && !marked && !(web && CHECKOUT_HOSTS.includes(link.hostname))) return;
  const player = inside ?? latest ?? players.values().next().value;
  if (!player) return;
  if (web) link.href = player.urlUpdater(link.href);
  // O menu "abrir em nova aba" não avisa se foi usado: leva o código, mas não conta.
  if (event.type !== "contextmenu") player.clicked(ours && link?.target === "_blank");
}
for (const type of ["click", "auxclick", "contextmenu"] as const) document.addEventListener(type, onPageClick, true);

class VslPlayer extends HTMLElement {
  config: VslPublicConfig | null = null;
  private readonly root = this.attachShadow({ mode: "open" });
  private readonly video = document.createElement("video");
  private readonly surface = element("button", "surface", "Assistir ao vídeo");
  private readonly overlay = element("div", "overlay");
  private readonly stage = element("div", "stage");
  private readonly inside = element("div", "inside");
  private readonly below = element("div", "below");
  /** Botões e conteúdo da página que ainda esperam o momento de aparecer. */
  private waiting: (Timed & { show: () => void })[] = [];
  private hls: HlsType | null = null;
  private tracker: Tracker | null = null;
  private booted = false;
  /** Prévia muda do autoplay: não conta como play. */
  private preview = false;
  /** O play atual já foi contado? Volta a false quando o vídeo termina. */
  private counted = false;
  /** video:play já saiu para esta reprodução? Evita repetir após seek ou travada. */
  private announced = false;
  private pitched = false;
  private furthest = 0;
  private reported = -1;
  private second = -1;
  private recoveries = 0;
  private refreshControls = () => {};

  get playerId() { return this.id.replace(/^vsl-/, ""); }
  get currentTime() { return this.video.currentTime; }
  set currentTime(value: number) { this.seek(value); }
  get duration() { return this.video.duration || this.config?.duration || 0; }
  get paused() { return this.video.paused || this.preview; }
  get volume() { return this.video.volume; }
  set volume(value: number) {
    this.video.volume = Math.min(1, Math.max(0, value));
    if (value > 0 && !this.preview) this.video.muted = false;
  }

  /** Código que liga uma venda a esta visita. Vazio até o player carregar e na prévia. */
  get conversionKey() {
    if (!this.config || !this.tracker) return "";
    return conversionKey(this.config.id, this.tracker.session, this.watchedSecond);
  }
  /** Devolve o endereço com o código da venda e as UTMs da página. */
  urlUpdater(url: string): string {
    const key = this.conversionKey;
    if (!key) return url;
    try {
      return checkoutUrl(new URL(url, location.href).href, this.config!.param, key, location.search);
    } catch {
      return url;
    }
  }
  /** Registra um clique de compra. Envia na hora: a pessoa está saindo da página. */
  clicked(opensTab = false) {
    this.tracker?.track("clicked", this.watchedSecond);
    this.tracker?.flush(true);
    if (opensTab) this.pause();
  }
  private get watchedSecond() { return this.preview ? 0 : Math.floor(this.video.currentTime); }

  play() {
    if (this.preview) return this.begin(0);
    this.clearOverlay();
    return this.video.play().catch(() => this.showBigPlay());
  }
  pause() { if (!this.preview) this.video.pause(); }
  seek(seconds: number) {
    if (!this.preview && Number.isFinite(seconds)) this.video.currentTime = Math.max(0, seconds);
  }
  fullscreen() {
    const video = this.video as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (this.requestFullscreen) void this.requestFullscreen().catch(() => {});
    else video.webkitEnterFullscreen?.();
  }

  connectedCallback() {
    if (this.booted) return;
    this.booted = true;
    void this.boot();
  }

  disconnectedCallback() {
    // Mover o elemento na página desconecta e reconecta; só encerra se ele saiu mesmo.
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.video.pause();
      this.tracker?.stop();
      players.delete(this);
      if (latest === this) latest = null;
      this.hls?.destroy();
      this.tracker = null;
      this.hls = null;
      this.booted = false;
    });
  }

  private emit(name: string, detail: Record<string, unknown> = { config: this.config, player: this }) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }

  private async boot() {
    const style = document.createElement("style");
    style.textContent = CSS;
    this.stage.replaceChildren(this.video, this.surface, this.overlay, this.inside);
    this.root.replaceChildren(style, this.stage, this.below);
    this.inside.hidden = true;
    let config: VslPublicConfig;
    try {
      const response = await fetch(`${API}config/${encodeURIComponent(this.playerId)}`, { credentials: "omit" });
      const body = await response.json();
      if (!response.ok) {
        console.warn(`[vsl-player] ${this.playerId}: ${body.error}`);
        return this.showMessage("Vídeo indisponível nesta página.");
      }
      config = body;
    } catch {
      return this.showMessage("Não foi possível carregar o vídeo.", () => void this.boot());
    }
    if (!this.isConnected) return;
    this.config = config;
    this.style.setProperty("--vsl-color", config.settings.color);
    this.style.setProperty("--vsl-ink", inkOn(config.settings.color));
    this.style.setProperty("--vsl-aspect", String(config.aspect));

    // data-preview é usado no painel: assistir ali não entra nos números.
    if (!this.hasAttribute("data-preview")) {
      this.tracker = new Tracker(`${API}collect`, config.id, () => this.takeProgress());
      this.tracker.track("viewed", 0);
      this.tracker.flush();
      players.add(this);
    }
    this.buildControls();
    this.buildOffer();
    this.listen();
    if (!(await this.load())) return;
    this.emit("player:ready");
    this.open();
  }

  /** Liga a fonte ao vídeo. false = já mostrou o erro ao visitante. */
  private async load(): Promise<boolean> {
    const { playlist, poster } = this.config!;
    const video = this.video;
    video.playsInline = true;
    video.preload = "auto";
    if (poster) video.poster = poster;
    const isHls = /\.m3u8(\?|$)/i.test(playlist);
    // No Safari o HLS nativo é mais leve e respeita o modo de economia do iPhone.
    const native = video.canPlayType("application/vnd.apple.mpegurl") !== "" && /Apple/.test(navigator.vendor);
    if (!isHls || native) {
      video.src = playlist;
      return true;
    }
    try {
      const Hls = await loadHls();
      if (!this.isConnected) return false;
      if (!Hls.isSupported()) {
        video.src = playlist;
        return true;
      }
      const hls = new Hls({ capLevelToPlayerSize: true });
      this.hls = hls;
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (!data.fatal) return;
        if (this.recoveries++ >= 5) this.failed();
        else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) setTimeout(() => hls.startLoad(), 1000 * this.recoveries);
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else this.failed();
      });
      hls.loadSource(playlist);
      hls.attachMedia(video);
      return true;
    } catch {
      this.failed();
      return false;
    }
  }

  private failed() {
    this.showMessage("Não foi possível carregar o vídeo.", () => {
      const at = this.preview ? 0 : this.video.currentTime;
      this.recoveries = 0;
      this.hls?.destroy();
      this.hls = null;
      void this.load().then((ok) => { if (ok) void this.begin(at); });
    });
  }

  /** Primeira tela: continuar de onde parou, prévia muda ou botão de play. */
  private open() {
    const { settings, duration } = this.config!;
    const saved = Number(store.get(this.resumeKey));
    if (settings.resume && saved >= RESUME_MARGIN && saved < duration - RESUME_MARGIN) return this.showResume(saved);
    if (!settings.autoplay) return this.showBigPlay();
    this.preview = true;
    this.video.muted = true;
    this.video.loop = true;
    this.emit("smartautoplay:video-ready");
    this.video.play().then(() => {
      if (!this.preview) return;
      this.showInvite();
      this.emit("smartautoplay:active");
    }, () => {
      // Economia de bateria ou política do navegador: cai para o botão de play.
      if (!this.preview) return;
      this.preview = false;
      this.showBigPlay();
    });
  }

  /** Começa a assistir de verdade, com som. Precisa partir de um toque do visitante. */
  private begin(at: number) {
    const wasPreview = this.preview;
    this.preview = false;
    this.video.loop = false;
    this.video.muted = false;
    this.second = -1;
    if (Math.abs(this.video.currentTime - at) > 0.01) this.video.currentTime = at;
    this.clearOverlay();
    if (wasPreview) {
      this.emit("smartautoplay:inactive");
      // A prévia já estava tocando: não haverá um novo evento "play".
      if (!this.video.paused) this.onPlaying();
    }
    return this.video.play().catch(() => this.showBigPlay());
  }

  private get resumeKey() { return `vsl:position:${this.playerId}`; }

  private takeProgress(): number | null {
    if (!this.counted) return null;
    const playing = !this.video.paused && !this.preview;
    if (!playing && this.furthest === this.reported) return null;
    this.reported = this.furthest;
    return this.furthest;
  }

  private onPlaying() {
    if (this.preview || this.announced) return;
    this.announced = true;
    this.inside.hidden = false;
    if (this.tracker) setLatest(this);
    this.surface.setAttribute("aria-label", "Pausar vídeo");
    this.emit("video:play");
    if (!this.counted) {
      this.counted = true;
      this.tracker?.track("started", this.video.currentTime);
      this.tracker?.flush();
    }
    this.refreshControls();
  }

  private listen() {
    const video = this.video;
    video.addEventListener("playing", () => {
      this.recoveries = 0;
      this.onPlaying();
    });
    video.addEventListener("pause", () => {
      this.announced = false;
      if (this.preview || video.ended) return;
      this.surface.setAttribute("aria-label", "Continuar vídeo");
      this.emit("video:pause");
      this.tracker?.track("paused", video.currentTime);
      this.tracker?.flush();
      this.refreshControls();
    });
    video.addEventListener("ended", () => {
      this.announced = false;
      this.furthest = Math.max(this.furthest, Math.floor(this.duration));
      this.tracker?.track("finished", this.duration);
      this.tracker?.flush();
      this.counted = false;
      store.remove(this.resumeKey);
      this.emit("video:ended");
      this.showBigPlay("Assistir de novo");
      this.refreshControls();
    });
    video.addEventListener("timeupdate", () => this.onTime());
    video.addEventListener("error", () => { if (!this.hls && video.error) this.failed(); });
    video.addEventListener("volumechange", () => this.refreshControls());

    const fullscreen = (on: boolean) => this.emit(on ? "fullscreen:enter" : "fullscreen:exit");
    this.addEventListener("fullscreenchange", () => fullscreen(document.fullscreenElement === this));
    video.addEventListener("webkitbeginfullscreen", () => fullscreen(true));
    video.addEventListener("webkitendfullscreen", () => fullscreen(false));

    this.surface.addEventListener("click", () => {
      if (this.preview) void this.begin(0);
      else if (video.paused) void this.play();
      else if (this.config!.settings.controls.play) this.pause();
    });
  }

  private onTime() {
    const time = this.video.currentTime;
    const second = Math.floor(time);
    if (this.preview) {
      if (second !== this.second) this.emit("smartautoplay:timeupdate", { time });
      this.second = second;
      return;
    }
    if (this.counted) this.furthest = Math.max(this.furthest, second);
    if (second === this.second) return;
    this.second = second;
    this.emit("video:timeupdate", { time });
    if (this.counted && second % 5 === 0) store.set(this.resumeKey, String(second));
    this.showDue(time);
    const pitch = this.config!.pitch;
    if (!this.pitched && pitch > 0 && time >= pitch) {
      this.pitched = true;
      this.emit("pitch:time");
    }
    this.refreshControls();
  }

  // ── Oferta: botões e conteúdo da página ──────────────────────────────────

  private buildOffer() {
    const { settings, aspect } = this.config!;
    this.waiting = [];
    this.inside.replaceChildren();
    this.below.replaceChildren();
    for (const button of settings.buttons) {
      const link = element("a", button.pulse ? "cta pulse" : "cta");
      link.textContent = button.text;
      link.href = button.url;
      if (button.newTab) { link.target = "_blank"; link.rel = "noopener"; }
      link.style.setProperty("--cta", button.color);
      link.style.setProperty("--cta-ink", button.textColor);
      link.hidden = true;
      (button.place === "inside" ? this.inside : this.below).append(link);
      this.waiting.push({ at: button.at, keep: button.keep, show: () => { link.hidden = false; } });
    }
    if (this.below.childElementCount) {
      // O código colado na página fixa a proporção do elemento; ela passa para o vídeo, e os botões ganham espaço.
      this.stage.style.aspectRatio = String(aspect);
      this.stage.classList.add("sized");
      this.style.setProperty("aspect-ratio", "auto");
      this.style.setProperty("background", "none");
    }
    const { reveal } = settings;
    // No painel e na prévia não há página de vendas ao redor.
    if (reveal && this.tracker) this.waiting.push({ ...reveal, show: () => this.reveal(reveal.selector) });
    const reached = this.tracker ? Number(store.get(this.reachedKey) ?? -1) : -1;
    this.waiting = this.waiting.filter((item) => {
      const at = this.momentOf(item);
      if (at !== 0 && !(item.keep && at <= reached)) return true;
      item.show();
      return false;
    });
  }

  private get reachedKey() { return `vsl:reached:${this.playerId}`; }

  /** "pitch" sem pitch definido nunca chega. */
  private momentOf({ at }: Timed) { return at === "pitch" ? this.config!.pitch || Infinity : at; }

  private showDue(time: number) {
    if (!this.waiting.some((item) => time >= this.momentOf(item))) return;
    let reached = Number(store.get(this.reachedKey) ?? -1);
    this.waiting = this.waiting.filter((item) => {
      const at = this.momentOf(item);
      if (time < at) return true;
      reached = Math.max(reached, at);
      item.show();
      return false;
    });
    if (this.tracker) store.set(this.reachedKey, String(reached));
  }

  private reveal(selector: string) {
    const show = () => {
      let found: NodeListOf<HTMLElement>;
      try {
        found = document.querySelectorAll<HTMLElement>(selector);
      } catch {
        return console.warn(`[vsl-player] seletor inválido: ${selector}`);
      }
      found.forEach((node) => {
        node.hidden = false;
        if (getComputedStyle(node).display !== "none") return;
        node.style.removeProperty("display");
        // Escondido por uma regra de CSS: volta ao padrão do elemento (bloco, linha…).
        if (getComputedStyle(node).display === "none") node.style.setProperty("display", "revert", "important");
      });
    };
    show();
    // O player pode carregar antes do resto da página.
    if (document.readyState !== "complete") addEventListener("load", show, { once: true });
  }

  // ── Interface ────────────────────────────────────────────────────────────

  private clearOverlay() {
    this.overlay.replaceChildren();
    this.overlay.className = "overlay";
  }

  private showInvite() {
    const { inviteTitle, inviteSubtitle, invitePosition } = this.config!.settings;
    const card = element("button", "invite");
    card.innerHTML = svg("muted");
    for (const [className, text] of [["title", inviteTitle], ["subtitle", inviteSubtitle]]) {
      if (!text) continue;
      const line = element("span", className);
      line.textContent = text;
      card.append(line);
    }
    if (!inviteTitle && !inviteSubtitle) card.setAttribute("aria-label", "Ativar som");
    card.addEventListener("click", () => void this.begin(0));
    this.overlay.className = `overlay ${invitePosition}`;
    this.overlay.replaceChildren(card);
  }

  private showBigPlay(label = "Assistir ao vídeo") {
    const button = element("button", "big", label);
    button.innerHTML = svg("play");
    button.addEventListener("click", () => void this.begin(this.video.ended ? 0 : this.video.currentTime));
    this.overlay.className = "overlay center";
    this.overlay.replaceChildren(button);
  }

  private showResume(at: number) {
    const card = element("div", "resume");
    const title = element("p", "title");
    title.textContent = "Você já começou a assistir este vídeo";
    const go = element("button", "primary");
    go.textContent = `Continuar de ${clock(at)}`;
    go.addEventListener("click", () => void this.begin(at));
    const restart = element("button", "secondary");
    restart.textContent = "Começar do início";
    restart.addEventListener("click", () => void this.begin(0));
    card.append(title, go, restart);
    this.overlay.className = "overlay center shade";
    this.overlay.replaceChildren(card);
  }

  private showMessage(text: string, retry?: () => void) {
    const card = element("div", "resume");
    card.setAttribute("role", "alert");
    const title = element("p", "title");
    title.textContent = text;
    card.append(title);
    if (retry) {
      const button = element("button", "primary");
      button.textContent = "Tentar de novo";
      button.addEventListener("click", () => { this.clearOverlay(); retry(); });
      card.append(button);
    }
    this.overlay.className = "overlay center shade";
    this.overlay.replaceChildren(card);
  }

  private buildControls() {
    const on = this.config!.settings.controls;
    this.root.querySelector(".bar")?.remove();
    if (!Object.values(on).some(Boolean)) return;
    const bar = element("div", "bar");
    const button = (label: string, action: () => void) => {
      const node = element("button", "control", label);
      node.addEventListener("click", action);
      bar.append(node);
      return node;
    };
    const play = on.play ? button("Pausar", () => (this.video.paused ? void this.play() : this.pause())) : null;
    let track: HTMLInputElement | null = null;
    if (on.progress) {
      const input = element("input", "track", "Posição do vídeo");
      input.type = "range";
      input.min = "0";
      input.addEventListener("input", () => this.seek(Number(input.value)));
      bar.append(input);
      track = input;
    } else bar.append(element("span", "space"));
    const time = on.time ? element("span", "time") : null;
    if (time) bar.append(time);
    const sound = on.volume ? button("Som", () => { this.video.muted = !this.video.muted; }) : null;
    if (on.speed) {
      const speed = button("Velocidade", () => {
        const next = SPEEDS[(SPEEDS.indexOf(this.video.playbackRate) + 1) % SPEEDS.length];
        this.video.playbackRate = next;
        speed.textContent = `${String(next).replace(".", ",")}×`;
      });
      speed.textContent = "1×";
    }
    if (on.fullscreen) button("Tela cheia", () => this.fullscreen()).innerHTML = svg("full");

    const swap = (node: HTMLElement | null, icon: keyof typeof ICON, label: string) => {
      if (!node || node.dataset.icon === icon) return;
      node.dataset.icon = icon;
      node.innerHTML = svg(icon);
      node.setAttribute("aria-label", label);
    };
    this.refreshControls = () => {
      bar.hidden = !this.counted;
      if (this.video.paused) swap(play, "play", "Assistir");
      else swap(play, "pause", "Pausar");
      if (this.video.muted) swap(sound, "muted", "Ativar som");
      else swap(sound, "sound", "Silenciar");
      if (track) {
        track.max = String(Math.floor(this.duration));
        track.value = String(this.video.currentTime);
        track.setAttribute("aria-valuetext", clock(this.video.currentTime));
        track.style.setProperty("--done", `${(this.video.currentTime / (this.duration || 1)) * 100}%`);
      }
      if (time) time.textContent = `${clock(this.video.currentTime)} / ${clock(this.duration)}`;
    };
    this.refreshControls();
    this.stage.append(bar);
  }
}

if (!customElements.get("vsl-player")) customElements.define("vsl-player", VslPlayer);
