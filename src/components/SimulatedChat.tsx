"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { RoomChatMessage, RoomSale } from "@/types/db";
import { HwAvatar, hwColorFor } from "./HwKit";
import { publicLocaleFor } from "@/lib/public-locale";
import { captureChatMessage } from "@/app/actions/chat";

type MsgData = { author_name: string; message: string; own?: boolean; previous?: boolean };

/** Mensagens mantidas na tela. Depois de 1h de aula o chat passa de mil
 *  itens; renderizar todos pesa no celular e ninguém rola até o começo. */
const MAX_RENDERED = 200;

/** Distância do fim (px) que ainda conta como "acompanhando o chat". */
const NEAR_BOTTOM_PX = 80;

type Item =
  | { kind: "msg"; id: string; at: number; data: MsgData }
  | { kind: "sale"; id: string; at: number; data: RoomSale };

/**
 * Nome para exibição: remove o sufixo de cidade/UF entre parênteses ou
 * colchetes (ex.: "daiane (Canoas/RS)" → "Daiane") e capitaliza. Mantém só o
 * nome para o chat não parecer roteirizado.
 */
function displayName(raw: string) {
  const noLocation = raw.replace(/\s*[([][^)\]]*[)\]]\s*$/g, "").trim();
  const base = noLocation || raw.trim();
  return base
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Só http/https. A cauda de pontuação fica de fora do link — sem isso um
 *  "veja em https://x.com/y." levaria o ponto final junto e quebraria a URL. */
const URL_NO_TEXTO = /(https?:\/\/[^\s<>"']+)/g;
const PONTUACAO_FINAL = /[.,;:!?)\]]+$/;

/** Rótulo curto do link: a URL de checkout completa ocupa três linhas no
 *  celular e polui o chat. Mostra domínio + primeiro trecho do caminho. */
function rotuloDoLink(url: string): string {
  try {
    const u = new URL(url);
    const caminho = u.pathname.replace(/\/$/, "");
    return (u.host + caminho).replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Transforma URLs do texto em links clicáveis. O roteiro do chat conta com
 *  isso — há mensagens do tipo "não consegui abrir o link". */
function comLinks(texto: string) {
  return texto.split(URL_NO_TEXTO).map((parte, i) => {
    if (i % 2 === 0) return parte;
    const cauda = parte.match(PONTUACAO_FINAL)?.[0] ?? "";
    const href = cauda ? parte.slice(0, -cauda.length) : parte;
    return (
      <span key={i}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all font-medium text-[var(--hw-red)] underline underline-offset-2 hover:text-[var(--hw-red-hover)]"
        >
          {rotuloDoLink(href)}
        </a>
        {cauda}
      </span>
    );
  });
}

const ChatRow = memo(function ChatRow({ item, salesTitle, presenterName, presenterAvatarUrl, locale }: {
  item: Item;
  salesTitle?: string | null;
  presenterName?: string | null;
  presenterAvatarUrl?: string | null;
  locale: ReturnType<typeof publicLocaleFor>;
}) {
  return (
    item.kind === "sale" ? (
      // verde é o único desvio do vermelho: sinaliza conversão
      <div
        className="flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 animate-[fadeIn_.3s_ease]"
      >
        <span className="text-base">🛒</span>
        <div className="text-[13px] leading-tight">
          {salesTitle && (
            <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-600">
              {salesTitle}
            </p>
          )}
          <p>
            <b>{item.data.buyer_name}</b> {item.data.product_label}
            {item.data.buyer_city && (
              <span className="text-[var(--hw-muted)]"> · {item.data.buyer_city}</span>
            )}
          </p>
        </div>
      </div>
    ) : (
      <div className="flex items-start gap-2.5 animate-[fadeIn_.3s_ease]">
        <HwAvatar
          name={item.data.author_name}
          size={30}
          presenterName={presenterName}
          presenterAvatarUrl={presenterAvatarUrl}
        />
        <div className="min-w-0">
          <p
            className="text-[13px] font-medium leading-tight"
            style={{
              color: item.data.own ? "var(--hw-red)" : hwColorFor(item.data.author_name),
            }}
          >
            {item.data.author_name}
            {item.data.previous && <span className="ml-2 text-xs text-[var(--hw-muted)]">{locale === "es" ? "Sesión anterior" : "Sessão anterior"}</span>}
            {item.data.own && (
              <span className="ml-1.5 rounded bg-[var(--hw-red)] px-1.5 py-px text-[10px] font-bold uppercase text-white">
                {locale === "es" ? "tú" : "você"}
              </span>
            )}
          </p>
          <p className="break-words text-[14px] leading-snug">
            {comLinks(item.data.message)}
          </p>
        </div>
      </div>
    )
  );
});

export function SimulatedChat({
  messages,
  sales,
  salesTitle,
  elapsed,
  viewerName,
  webinarId,
  registrationToken,
  sessionStart,
  presenterName,
  presenterAvatarUrl,
  viewers,
  embedded = false,
  loading = false,
  language,
}: {
  messages: RoomChatMessage[];
  sales: RoomSale[];
  salesTitle?: string | null;
  elapsed: number;
  viewerName?: string | null;
  webinarId?: string | null;
  registrationToken?: string | null;
  sessionStart?: string;
  /** Quem apresenta — recebe a foto no avatar (o resto do chat usa inicial). */
  presenterName?: string | null;
  presenterAvatarUrl?: string | null;
  /** Espectadores "assistindo agora" — mostrado no topo do chat. */
  viewers?: number | null;
  /** Quando o chat está dentro do painel com abas, o contorno pertence ao
   * painel externo — evita desenhar um segundo card dentro dele. */
  embedded?: boolean;
  /** O roteiro ainda está a caminho (baixado sob demanda pela sala). */
  loading?: boolean;
  language?: string | null;
}) {
  const locale = publicLocaleFor(language);
  const boxRef = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const [draft, setDraft] = useState("");
  const [mine, setMine] = useState<{ id: string; at: number; message: string; name: string }[]>([]);
  const [guestName, setGuestName] = useState("");
  const [nameOpen, setNameOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(false);
  const sendingRef = useRef(false);
  const nameKey = `aw_chat_name:${webinarId}:${sessionStart}`;

  const timeline = useMemo<Item[]>(() => {
    const items: Item[] = [
      ...messages.map((m): Item => ({
        kind: "msg",
        id: m.id,
        at: m.at_seconds,
        data: { author_name: m.from_previous_session ? (locale === "es" ? "Participante" : "Participante") : displayName(m.author_name), message: m.message, previous: m.from_previous_session },
      })),
      ...mine.map((m): Item => ({
        kind: "msg",
        id: m.id,
        at: m.at,
        data: { author_name: displayName(m.name), message: m.message, own: true },
      })),
      ...sales.map((s): Item => ({ kind: "sale", id: s.id, at: s.at_seconds, data: s })),
    ];
    return items.sort((a, b) => a.at - b.at);
  }, [messages, mine, sales, locale]);

  // Only locate the visible boundary on each tick; normalize and sort when data changes.
  let low = 0;
  let high = timeline.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (timeline[middle].at <= elapsed) low = middle + 1;
    else high = middle;
  }
  const visible = useMemo(() => timeline.slice(0, low), [timeline, low]);
  const rendered = useMemo(() => visible.slice(-MAX_RENDERED), [visible]);

  // Só desce sozinho quem está no fim do chat. Quem subiu para ler uma
  // mensagem não é arrancado de lá a cada mensagem nova: ganha um aviso.
  const stickRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [seenCount, setSeenCount] = useState(0);
  const unseen = atBottom ? 0 : Math.max(0, visible.length - seenCount);

  function onScroll() {
    const el = boxRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    stickRef.current = near;
    setAtBottom(near);
    if (near) setSeenCount(visible.length);
  }

  function scrollToBottom(smooth = false) {
    const el = boxRef.current;
    if (!el) return;
    stickRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }

  useEffect(() => {
    if (stickRef.current) scrollToBottom();
  }, [visible.length]);

  async function send(name: string) {
    const text = draft.trim();
    if (!text || !name.trim() || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setSendError(false);
    const at = Math.max(0, Math.floor(elapsed));
    try {
      if (webinarId && sessionStart) {
        const result = await captureChatMessage({ webinarId, registrationToken, sessionStart, name: name.trim().slice(0, 100), message: text, elapsed: at });
        if (!result.ok) throw new Error("chat save failed");
      }
      seq.current += 1;
      stickRef.current = true;
      setMine((prev) => [...prev, { id: `me-${seq.current}`, at, message: text, name }]);
      setDraft("");
    } catch { setSendError(true); }
    finally { sendingRef.current = false; setSending(false); }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    let name = viewerName?.trim() || guestName.trim();
    if (!name) { try { name = sessionStorage.getItem(nameKey)?.trim() || ""; } catch {} }
    if (!name) { setNameOpen(true); return; }
    void send(name);
  }

  return (
    <div
      className={`flex h-full flex-col overflow-hidden bg-[var(--hw-surface)] ${
        embedded ? "" : "rounded-2xl border border-[var(--hw-border)]"
      }`}
    >
      <div className="flex items-center justify-between border-b border-[var(--hw-border)] px-4 py-3">
        <span className="text-[15px] font-semibold">{locale === "es" ? "Chat en vivo" : "Chat ao vivo"}</span>
        <span className="rounded-full bg-[var(--hw-chip)] px-2.5 py-1 text-[12px] text-[var(--hw-muted)]">
          {viewers
            ? `👁 ${viewers} ${locale === "es" ? "viendo" : "assistindo"}`
            : `${visible.length} ${locale === "es" ? "mensajes" : "mensagens"}`}
        </span>
      </div>

      <div className="relative min-h-0 flex-1">
      <div
        ref={boxRef}
        onScroll={onScroll}
        className="h-full space-y-3.5 overflow-y-auto px-4 py-3.5 [overflow-anchor:auto]"
      >
        {visible.length === 0 && (
          <p className="text-[14px] text-[var(--hw-muted)]">
            {loading
              ? locale === "es"
                ? "Cargando mensajes…"
                : "Carregando mensagens…"
              : locale === "es"
                ? "Los mensajes aparecerán durante la clase…"
                : "As mensagens aparecerão durante a aula…"}
          </p>
        )}
        {rendered.map((item) => (
          <ChatRow
            key={`${item.kind}:${item.id}`}
            item={item}
            salesTitle={salesTitle}
            presenterName={presenterName}
            presenterAvatarUrl={presenterAvatarUrl}
            locale={locale}
          />
        ))}
      </div>
      {unseen > 0 && (
        <button
          type="button"
          onClick={() => scrollToBottom(true)}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--hw-red)] px-4 py-2 text-[13px] font-semibold text-white shadow-lg"
        >
          ↓{" "}
          {locale === "es"
            ? `${unseen} ${unseen === 1 ? "mensaje nuevo" : "mensajes nuevos"}`
            : `${unseen} ${unseen === 1 ? "nova mensagem" : "novas mensagens"}`}
        </button>
      )}
      </div>

      {webinarId && <p className="px-3 pt-2 text-xs text-[var(--hw-muted)]">{locale === "es" ? "Los mensajes pueden guardarse hasta 7 días y reutilizarse sin tu nombre en sesiones posteriores." : "As mensagens podem ser salvas por até 7 dias e reutilizadas sem seu nome em sessões futuras."}</p>}
      {sendError && <p role="alert" className="px-3 text-xs text-red-500">{locale === "es" ? "No se pudo enviar. Inténtalo de nuevo." : "Não foi possível enviar. Tente novamente."}</p>}
      <form onSubmit={submit} className="flex items-center gap-2 border-t border-[var(--hw-border)] p-3">
        <input
          value={draft}
          disabled={sending}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={200}
          placeholder={locale === "es" ? "Enviar mensaje…" : "Enviar mensagem…"}
          className="flex-1 rounded-full border border-[var(--hw-border)] bg-[var(--hw-bg-soft)] px-4 py-2 text-[16px] text-[var(--hw-text)] outline-none placeholder:text-[var(--hw-muted)] focus:border-[var(--hw-red)]"
        />
        <button
          type="submit"
          disabled={!draft.trim() || sending}
          className="rounded-full bg-[var(--hw-red)] px-4 py-2.5 text-[14px] font-semibold text-white transition hover:bg-[var(--hw-red-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {locale === "es" ? "Enviar" : "Enviar"}
        </button>
      </form>
      {nameOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
        <form role="dialog" aria-modal="true" aria-label={locale === "es" ? "Tu nombre" : "Seu nome"} className="w-full max-w-sm space-y-4 rounded-2xl bg-[var(--hw-surface)] p-6 shadow-xl" onSubmit={(e) => {
          e.preventDefault();
          const name = guestName.trim();
          if (!name) return;
          try { sessionStorage.setItem(nameKey, name); } catch {}
          setNameOpen(false);
          void send(name);
        }}>
          <h2 className="text-lg font-semibold">{locale === "es" ? "Participa en el chat" : "Participe do chat"}</h2>
          <label className="block text-sm">{locale === "es" ? "¿Cómo te llamas?" : "Como você se chama?"}
            <input autoFocus required maxLength={100} value={guestName} onChange={(e) => setGuestName(e.target.value)} className="mt-2 w-full rounded-lg border border-[var(--hw-border)] bg-[var(--hw-bg-soft)] p-3" />
          </label>
          <div className="flex justify-end gap-3"><button type="button" onClick={() => { setGuestName(""); setNameOpen(false); }}>Cancelar</button><button disabled={!guestName.trim()} className="rounded-lg bg-[var(--hw-red)] px-4 py-2 text-white">Entrar</button></div>
        </form>
      </div>}
    </div>
  );
}
