import Script from "next/script";
import { CustomScript, type LeadTargets } from "./LeadTracking";
import type { TrackingConfig } from "@/lib/tracking";

/** Destinos do evento de Lead para os componentes de cliente. */
export function leadTargets(config: TrackingConfig): LeadTargets {
  return {
    facebook: Boolean(config.facebookPixelId),
    tiktok: Boolean(config.tiktokPixelId),
    gtm: Boolean(config.gtmId),
  };
}

/**
 * Pixel do Meta, Pixel do TikTok, Google Tag Manager e script personalizado
 * configurados na etapa Integrações do webinar. Cada um dispara a própria
 * visualização de página ao carregar; o evento de Lead sai de `trackLead`.
 *
 * Os IDs já chegam validados por `trackingConfig` — por isso podem ir para
 * dentro do código inline sem risco de injeção.
 *
 * Atenção: se o mesmo pixel estiver também dentro do GTM, ele conta em dobro.
 * Use um caminho ou o outro.
 */
export function WebinarTracking({ config, scope }: { config: TrackingConfig; scope: string }) {
  const { facebookPixelId, tiktokPixelId, gtmId, customScript } = config;

  return (
    <>
      {facebookPixelId && (
        <Script id={`aw-fb-${facebookPixelId}`} strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${facebookPixelId}');fbq('track','PageView');`}
        </Script>
      )}

      {tiktokPixelId && (
        <Script id={`aw-tt-${tiktokPixelId}`} strategy="afterInteractive">
          {`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load('${tiktokPixelId}');ttq.page();}(window,document,'ttq');`}
        </Script>
      )}

      {gtmId && (
        <Script id={`aw-gtm-${gtmId}`} strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`}
        </Script>
      )}

      {customScript && <CustomScript html={customScript} scope={scope} />}
    </>
  );
}
