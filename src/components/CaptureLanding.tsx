import { headers } from "next/headers";
import { getImageProps } from "next/image";
import { ChristmasCapture } from "@/components/ChristmasCapture";
import { isChristmasSessions, isPortugueseChristmasWebinar, PORTUGUESE_CHRISTMAS_TIMES, validTimeZone } from "@/lib/christmas-sessions";
import { getRoomRenderTime } from "@/lib/public-webinar";
import { SignupForm } from "@/components/SignupForm";
import { leadTargets } from "@/components/WebinarTracking";
import { trackingConfigFor } from "@/lib/tracking";
import { displayTitle } from "@/components/Brand";
import { paragraphs, richText } from "@/lib/rich-text";
import type { Webinar } from "@/types/db";

/**
 * Página de captura: card branco sobre fundo preto, com o texto e o formulário
 * à esquerda, a imagem à direita e a faixa de escassez embaixo.
 *
 * Todo o conteúdo vem da etapa Login do painel (título, imagem, cores do botão,
 * campos do formulário, barra de progresso) — nada é fixo no código.
 */
/**
 * Versões redimensionadas da imagem da captura (srcset). Usamos só `src`,
 * `srcSet` e `sizes`: sem largura/altura fixas, a imagem mantém a proporção
 * original da arte — só deixa de baixar o arquivo cheio no celular.
 */
function responsiveImage(src: string) {
  if (!src.startsWith("/")) return { src };
  const { props } = getImageProps({
    src,
    alt: "",
    width: 1200,
    height: 800,
    sizes: "(min-width: 1024px) 560px, 100vw",
  });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes };
}

export async function CaptureLanding({ webinar }: { webinar: Webinar }) {
  // País do visitante pelo cabeçalho que a Vercel já envia — antes o navegador
  // consultava um serviço externo (ipapi.co) só para pré-selecionar o DDI.
  const requestHeaders = await headers();
  const country = requestHeaders.get("x-vercel-ip-country")?.toLowerCase() ?? null;
  const isChristmas = isChristmasSessions(webinar.slug, webinar.id);
  const isSpanish = /^es(?:-|$)/i.test(webinar.language);
  const heading = webinar.capture_title?.trim() || displayTitle(webinar.title);
  const body = webinar.description?.trim();
  const image = webinar.capture_image_url?.trim();
  const scarcity =
    webinar.capture_scarcity_text?.trim() ||
    (isSpanish
      ? "No pierdas tiempo, las plazas se están agotando:"
      : "Não perca tempo, vagas acabando:");
  const progress = Math.min(100, Math.max(0, webinar.progress_start ?? 0));

  const isOnboarding = webinar.slug === "onboarding" && isSpanish;
  const signup = (
      <SignupForm
        webinarId={webinar.id}
        language={webinar.language}
        availableTimes={isPortugueseChristmasWebinar(webinar.id) ? PORTUGUESE_CHRISTMAS_TIMES : webinar.available_times}
        timezone={webinar.timezone}
        type={webinar.type}
        jitIntervalMinutes={webinar.jit_interval_minutes}
        durationSeconds={webinar.duration_seconds}
        recurrenceEnabled={webinar.recurrence_enabled}
        recurrenceFreq={webinar.recurrence_freq}
        recurrenceDays={webinar.recurrence_days}
        formFields={webinar.form_fields}
        christmasSchedule={isChristmas ? {
          initialNow: getRoomRenderTime(),
          detectedTimezone: validTimeZone(requestHeaders.get("x-vercel-ip-timezone")),
        } : undefined}
        detectedCountry={country}
        leadTargets={leadTargets(trackingConfigFor(webinar))}
        buttonLabel={
          webinar.capture_button_label ||
          (isSpanish ? "Ver transmisión" : "Confirme sua presença")
        }
        buttonColor={isOnboarding ? "#176749" : webinar.capture_button_color}
        buttonTextColor={isOnboarding ? "#ffffff" : webinar.capture_button_text_color}
      />
  );

  if (isChristmas) return <ChristmasCapture signup={signup} language={webinar.language} slug={webinar.slug} webinarId={webinar.id} />;

  if (isOnboarding) {
    return (
      <div lang="es" className="cap-theme onboarding-capture min-h-screen">
        <div className="mx-auto max-w-[1160px] px-5 py-7 sm:px-8 sm:py-12 lg:py-16">
          <header className="mb-8 flex flex-wrap items-center justify-between gap-3 lg:mb-12">
            <div className="flex items-center gap-2.5 text-sm font-bold tracking-tight text-[#194d39] sm:text-base">
              <span className="grid size-9 place-items-center rounded-xl bg-[#176749] text-white">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21C9 18 4 14 4 9a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 5-5 9-8 12Z"/><path d="M8 12h2l1.5-2.5 2 5 1.5-2.5H17"/></svg>
              </span>
              Protocolo Completo
            </div>
            <span className="rounded-full border border-[#c8ded0] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#285e46]">Sesión de bienvenida</span>
          </header>
          <div className="grid items-start gap-9 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,.95fr)] lg:gap-16">
            <section className="min-w-0 lg:pt-5">
              <p className="mb-4 text-xs font-bold tracking-[.14em] uppercase text-[#176749]">Tu primer paso</p>
              <h1 className="max-w-xl text-balance text-[clamp(2rem,4vw,3.55rem)] font-bold leading-[1.1] tracking-[-.04em] text-[#173b2d]">
                {richText(heading)}
              </h1>
              {body && <div className="mt-5 max-w-lg space-y-3 text-base leading-relaxed text-[#476154] sm:text-[17px]">
                {paragraphs(body).map((p, i) => <p key={i}>{richText(p)}</p>)}
              </div>}
              {image && (
                <div className="mt-8 hidden overflow-hidden rounded-3xl bg-[#dbe9df] lg:block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img {...responsiveImage(image)} alt="" decoding="async" className="h-auto max-h-[340px] w-full object-contain" />
                </div>
              )}
            </section>
            <section aria-labelledby="onboarding-form-title" className="rounded-[24px] border border-[#d7e5db] bg-white p-5 shadow-[0_16px_60px_-28px_#174d3950] sm:p-8 lg:p-9">
              <div className="mb-6 border-b border-[#e1ebe3] pb-5">
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#176749]">Registro de acceso</p>
                <h2 id="onboarding-form-title" className="text-2xl font-bold tracking-tight text-[#173b2d]">Reserva tu horario</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#536b5d]">Elige una sesión disponible y completa tus datos para acceder a la clase.</p>
              </div>
              {signup}
              <p className="mt-5 flex items-center justify-center gap-2 text-center text-xs leading-relaxed text-[#536b5d]">
                <svg aria-hidden="true" className="shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
                Tus datos se utilizan para gestionar tu acceso.
              </p>
            </section>
          </div>
          <footer className="mt-10 border-t border-[#cbded0] pt-5 text-center text-xs text-[#536b5d]">Protocolo Completo · Bienvenida al programa</footer>
        </div>
      </div>
    );
  }


  return (
    <div
      lang={isSpanish ? "es-ES" : "pt-BR"}
      className="cap-theme min-h-full py-3 sm:py-10 lg:py-8"
    >
      <div className="mx-auto w-full max-w-[1240px] px-3 sm:px-5">
        <div className="rounded-[26px] bg-white px-6 py-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.6)] sm:px-10 sm:py-12 lg:px-12 lg:py-9">
          <div className="grid items-center gap-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)] lg:gap-10">
            {/* ---- Texto + formulário ---- */}
            <div className="min-w-0">
              {webinar.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={webinar.logo_url} alt="" className="mb-4 h-10 w-auto object-contain sm:mb-6 lg:mb-4" />
              )}

              <h1 className="text-[22px] font-bold leading-[1.18] tracking-[-0.01em] text-[color:var(--cap-ink)] sm:text-[34px]">
                {richText(heading)}
              </h1>

              {body && (
                <div className="mt-3 space-y-2 sm:mt-5 sm:space-y-3.5 lg:mt-4 lg:space-y-2.5">
                  {paragraphs(body).map((p, i) => (
                    <p key={i} className="text-[13px] leading-[1.5] text-[color:var(--cap-muted)] sm:text-[17px] sm:leading-[1.62] lg:leading-[1.5]">
                      {richText(p)}
                    </p>
                  ))}
                </div>
              )}

              <div className="mt-5 sm:mt-7 lg:mt-5">
                {signup}
              </div>
            </div>

            {/* ---- Imagem ---- */}
            {image && (
              <div className="overflow-hidden rounded-[18px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  {...responsiveImage(image)}
                  alt=""
                  decoding="async"
                  className="h-full max-h-[300px] w-full object-cover sm:max-h-[400px] lg:max-h-[500px]"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ---- Faixa de escassez ---- */}
      {webinar.progress_bar_enabled && (
        <div className="mt-7 bg-white px-5 py-7 sm:px-10 lg:mt-5 lg:py-5">
          <div className="mx-auto flex max-w-[1240px] flex-col items-center gap-5 sm:flex-row sm:justify-between sm:gap-10 lg:gap-8">
            <p className="text-center text-[15px] font-bold uppercase leading-tight tracking-[-0.01em] text-[color:var(--cap-ink)] sm:text-left sm:text-[26px]">
              {scarcity}
            </p>
            <div className="w-full max-w-[420px] shrink-0">
              <div
                className="h-3 w-full overflow-hidden rounded-full bg-[#d4d7dc]"
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${progress}%`, background: webinar.progress_bar_color }}
                />
              </div>
              <p className="mt-2.5 text-center text-[13px] font-bold text-[color:var(--cap-ink)] sm:text-[17px]">
                {progress}% {isSpanish ? "completado" : "completo"}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
