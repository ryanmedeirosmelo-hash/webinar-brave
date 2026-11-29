/**
 * Integrações de rastreio configuradas no painel (etapa Integrações).
 *
 * As integrações ficam em `webinar.integrations`, junto de tokens de CRM que
 * nunca podem chegar ao navegador. Aqui extraímos SÓ os identificadores
 * públicos de rastreio, validados por formato — um valor fora do padrão é
 * ignorado em vez de ir parar dentro de um <script>.
 */

type IntegrationConfig = { enabled?: unknown; value?: unknown };

export type TrackingConfig = {
  facebookPixelId: string | null;
  tiktokPixelId: string | null;
  gtmId: string | null;
  /** HTML livre (com <script>) colado no painel. Só admins o definem. */
  customScript: string | null;
};

const FACEBOOK_PIXEL = /^\d{8,20}$/;
const TIKTOK_PIXEL = /^[A-Z0-9]{10,30}$/i;
const GTM_CONTAINER = /^GTM-[A-Z0-9]{4,12}$/i;
const MAX_CUSTOM_SCRIPT = 20_000;

function enabledValue(integrations: Record<string, unknown> | null | undefined, key: string) {
  const raw = integrations?.[key];
  if (!raw || typeof raw !== "object") return null;
  const config = raw as IntegrationConfig;
  if (config.enabled !== true || typeof config.value !== "string") return null;
  return config.value.trim() || null;
}

function matching(value: string | null, pattern: RegExp) {
  return value && pattern.test(value) ? value : null;
}

export function trackingConfig(
  integrations: Record<string, unknown> | null | undefined
): TrackingConfig {
  const custom = enabledValue(integrations, "custom_script");
  return {
    facebookPixelId: matching(enabledValue(integrations, "facebook_pixel"), FACEBOOK_PIXEL),
    tiktokPixelId: matching(enabledValue(integrations, "tiktok_pixel"), TIKTOK_PIXEL),
    gtmId: matching(enabledValue(integrations, "gtm")?.toUpperCase() ?? null, GTM_CONTAINER),
    customScript: custom && custom.length <= MAX_CUSTOM_SCRIPT ? custom : null,
  };
}

export function hasTracking(config: TrackingConfig) {
  return Boolean(
    config.facebookPixelId || config.tiktokPixelId || config.gtmId || config.customScript
  );
}
