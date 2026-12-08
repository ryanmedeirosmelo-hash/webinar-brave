"use client";

import { useEffect, useMemo, useState } from "react";
import type { RoomChatMessage, RoomSale } from "@/types/db";

export type RoomScript = { messages: RoomChatMessage[]; sales: RoomSale[] };

/** Espera entre as tentativas: o chat é prova social, não pode sumir por um
 *  engasgo do 4G — mas também não pode martelar a rede de quem está sem sinal. */
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

const EMPTY: RoomScript = { messages: [], sales: [] };

function normalize(data: unknown): RoomScript {
  const value = (data ?? {}) as Partial<RoomScript>;
  return {
    messages: Array.isArray(value.messages) ? value.messages : [],
    sales: Array.isArray(value.sales) ? value.sales : [],
  };
}

/**
 * Roteiro do chat da sala.
 *
 * Com `src`, ele não vem no HTML: é baixado quando `wanted` liga (o player liga
 * no último minuto da contagem ou ao entrar com a aula em andamento). Enquanto
 * não chega, devolve `null`. Sem `src`, usa o roteiro embutido nas props — a
 * revisão do painel e o link pessoal de um webinar fora do ar.
 *
 * `bypassCache` (preview do painel) fura o CDN para quem acabou de editar o
 * chat ver a versão nova na hora.
 */
export function useRoomScript({
  src,
  messages,
  sales,
  wanted,
  bypassCache = false,
}: {
  src?: string | null;
  messages?: RoomChatMessage[];
  sales?: RoomSale[];
  wanted: boolean;
  bypassCache?: boolean;
}): RoomScript | null {
  const inline = useMemo<RoomScript>(
    () => (messages || sales ? { messages: messages ?? [], sales: sales ?? [] } : EMPTY),
    [messages, sales]
  );
  const [loaded, setLoaded] = useState<{ src: string; script: RoomScript } | null>(null);
  const current = src && loaded?.src === src ? loaded.script : null;
  const needed = Boolean(src) && wanted && !current;

  useEffect(() => {
    if (!needed || !src) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = (attempt: number) => {
      const url = bypassCache ? `${src}?t=${Date.now()}` : src;
      fetch(url, { cache: bypassCache ? "no-store" : "default" })
        .then(async (res) => {
          // 404: o webinar saiu do ar — não há roteiro para esperar.
          if (res.status === 404) return EMPTY;
          if (!res.ok) throw new Error(`roteiro ${res.status}`);
          return normalize(await res.json());
        })
        .then((script) => {
          if (!cancelled) setLoaded({ src, script });
        })
        .catch(() => {
          if (cancelled || attempt >= RETRY_DELAYS_MS.length) return;
          timer = setTimeout(() => load(attempt + 1), RETRY_DELAYS_MS[attempt]);
        });
    };

    load(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [bypassCache, needed, src]);

  return src ? current : inline;
}
