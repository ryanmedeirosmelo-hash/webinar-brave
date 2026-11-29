"use client";

import { useEffect } from "react";

/** Quais destinos estão ligados neste webinar (só os IDs públicos). */
export type LeadTargets = { facebook: boolean; tiktok: boolean; gtm: boolean };

type TrackingWindow = Window & {
  fbq?: (...args: unknown[]) => void;
  ttq?: { track: (...args: unknown[]) => void };
  dataLayer?: unknown[];
};

const RETRY_MS = 250;
const GIVE_UP_MS = 10_000;

/**
 * Espera a biblioteca do pixel existir antes de disparar. Os scripts entram
 * depois da hidratação; o evento pode ser pedido antes disso, logo na chegada
 * à página após o cadastro.
 */
function whenReady(ready: () => boolean, run: () => void) {
  const startedAt = Date.now();
  const attempt = () => {
    if (ready()) return run();
    if (Date.now() - startedAt < GIVE_UP_MS) window.setTimeout(attempt, RETRY_MS);
  };
  attempt();
}

/**
 * Dispara o evento de cadastro concluído em todos os destinos ligados.
 * Idempotente por `eventId`: recarregar a página não conta o lead de novo.
 */
export function trackLead(eventId: string, targets: LeadTargets) {
  if (!targets.facebook && !targets.tiktok && !targets.gtm) return;

  const storageKey = `aw_lead_sent:${eventId}`;
  try {
    if (localStorage.getItem(storageKey)) return;
    localStorage.setItem(storageKey, "1");
  } catch {
    // Sem storage seguimos sem a trava local; a plataforma ainda deduplica
    // pelo eventId.
  }

  const w = window as TrackingWindow;

  if (targets.gtm) {
    // A fila do GTM aceita eventos antes de o container terminar de carregar.
    w.dataLayer = w.dataLayer ?? [];
    w.dataLayer.push({ event: "lead", event_id: eventId });
  }
  if (targets.facebook) {
    whenReady(
      () => typeof w.fbq === "function",
      () => w.fbq?.("track", "Lead", {}, { eventID: eventId })
    );
  }
  if (targets.tiktok) {
    whenReady(
      () => typeof w.ttq?.track === "function",
      () => w.ttq?.track("CompleteRegistration", {}, { event_id: eventId })
    );
  }
}

/**
 * Colocado na página de destino do cadastro: dispara o Lead uma vez e limpa o
 * marcador da URL, para o link copiado ou recarregado não contar de novo.
 */
export function LeadEvent({
  eventId,
  targets,
  param,
}: {
  eventId: string;
  targets: LeadTargets;
  /** Parâmetro da URL que marca a chegada logo após o cadastro. */
  param: string;
}) {
  useEffect(() => {
    trackLead(eventId, targets);
    const url = new URL(window.location.href);
    if (url.searchParams.has(param)) {
      url.searchParams.delete(param);
      window.history.replaceState(window.history.state, "", url);
    }
  }, [eventId, targets, param]);

  return null;
}

/**
 * "Script personalizado" do painel. HTML inserido via innerHTML não executa
 * <script>, então recriamos cada script como elemento novo. Roda uma vez por
 * carregamento de página.
 */
export function CustomScript({ html, scope }: { html: string; scope: string }) {
  useEffect(() => {
    const marker = `data-aw-custom-${scope}`;
    if (document.body.hasAttribute(marker)) return;
    document.body.setAttribute(marker, "");

    const template = document.createElement("template");
    template.innerHTML = html;
    for (const node of Array.from(template.content.childNodes)) {
      if (node instanceof HTMLScriptElement) {
        const script = document.createElement("script");
        for (const attr of Array.from(node.attributes)) script.setAttribute(attr.name, attr.value);
        script.text = node.text;
        document.body.appendChild(script);
      } else {
        document.body.appendChild(node);
      }
    }
  }, [html, scope]);

  return null;
}
