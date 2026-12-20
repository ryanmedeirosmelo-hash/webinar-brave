import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { supabaseAdmin } from "@/lib/supabase/server";
import { rotatePreviewCode, saveIntegrations } from "@/app/admin/actions";
import { ConfirmAction } from "@/components/ConfirmAction";
import { input, card, saveBtn } from "../_steps";
import { Toggle, SectionTitle } from "../_fields";
import { PublicLinkActions } from "@/components/PublicLinkActions";
import { publicLeadOrigin } from "@/lib/public-links";
import type { Webinar } from "@/types/db";

export const dynamic = "force-dynamic";

const INTEGRATIONS: { key: string; name: string; mono: string; tint: string; placeholder: string; hint?: string }[] = [
  { key: "active_campaign", name: "Active Campaign", mono: "AC", tint: "text-sky-300 bg-sky-400/10", placeholder: "API URL / token" },
  {
    key: "whatsapp",
    name: "WhatsApp de suporte",
    mono: "WA",
    tint: "text-emerald-300 bg-emerald-400/10",
    placeholder: "Ex.: (11) 99999-9999",
    hint: "Exibe o botão de suporte no fim da aula. Números do Brasil recebem o DDI +55 automaticamente.",
  },
  {
    key: "whatsapp_group",
    name: "Grupo de WhatsApp",
    mono: "GR",
    tint: "text-emerald-300 bg-emerald-400/10",
    placeholder: "https://chat.whatsapp.com/…",
    hint: "Botão “Entrar no grupo” na contagem regressiva. Quem entra no grupo recebe os avisos e comparece mais.",
  },
  { key: "keap", name: "Keap", mono: "Kp", tint: "text-orange-300 bg-orange-400/10", placeholder: "Token" },
  { key: "sellflux", name: "SellFlux", mono: "SF", tint: "text-slate-300 bg-slate-400/10", placeholder: "Webhook / token" },
  { key: "kommo", name: "Kommo", mono: "Km", tint: "text-violet-300 bg-violet-400/10", placeholder: "Token" },
  { key: "manychat", name: "ManyChat", mono: "MC", tint: "text-blue-300 bg-blue-400/10", placeholder: "Token" },
  { key: "webhook", name: "WebHook", mono: "WH", tint: "text-[#e3cfa0] bg-[#cbad78]/10", placeholder: "https://…/webhook" },
  { key: "gtm", name: "Google Tag Manager", mono: "GT", tint: "text-amber-300 bg-amber-400/10", placeholder: "GTM-XXXX", hint: "Carrega o container nas páginas do lead e envia o evento “lead” ao dataLayer no cadastro." },
  { key: "custom_script", name: "Script personalizado", mono: "{}", tint: "text-slate-300 bg-slate-400/10", placeholder: "<script>…</script>" },
  { key: "facebook_pixel", name: "Facebook Pixel", mono: "f", tint: "text-blue-300 bg-blue-400/10", placeholder: "Pixel ID", hint: "Carrega o pixel nas páginas do lead e dispara “Lead” no cadastro. Não coloque o mesmo pixel também dentro do GTM." },
  { key: "tiktok_pixel", name: "Tiktok Pixel", mono: "TT", tint: "text-rose-300 bg-rose-400/10", placeholder: "Pixel ID", hint: "Carrega o pixel nas páginas do lead e dispara “CompleteRegistration” no cadastro." },
];

type Cfg = { enabled?: boolean; value?: string };

export default async function StepIntegracoes({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ salvo?: string }>;
}) {
  const { id } = await params;
  const saved = (await searchParams).salvo === "1";
  const { data: w } = await supabaseAdmin()
    .from("webinars")
    .select("integrations, slug, type")
    .eq("id", id)
    .single<Pick<Webinar, "integrations" | "slug" | "type">>();
  if (!w) notFound();

  // Consulta separada: se a migração do código de preview ainda não rodou, só o
  // card de preview avisa — o resto da página continua funcionando.
  const { data: previewRow, error: previewError } = await supabaseAdmin()
    .from("webinars")
    .select("preview_code")
    .eq("id", id)
    .maybeSingle<Pick<Webinar, "preview_code">>();
  const previewCode = previewError ? null : (previewRow?.preview_code ?? null);
  const previewPath = previewCode
    ? `/sala/${w.slug}?preview=${encodeURIComponent(previewCode)}`
    : null;

  const map = (w.integrations ?? {}) as Record<string, Cfg>;
  const leadOrigin = publicLeadOrigin();
  const publicLinks = [
    {
      name: "Sala de espera",
      path: `/sala/${w.slug}`,
      hint: "Mostra a contagem e abre a transmissão sozinha no horário configurado.",
    },
    {
      name: "Entrar direto",
      path: `/entrar/${w.slug}`,
      hint: "Não pede cadastro: antes da aula leva à espera; durante, abre a transmissão.",
    },
    {
      name: "Página de cadastro",
      path: `/cadastro/${w.slug}`,
      hint: "Formulário de inscrição estável, sem depender da configuração da sala.",
    },
    {
      name: "Página de obrigado",
      path: `/obrigado/${w.slug}`,
      hint: "Página final própria deste webinar.",
    },
    {
      name: "Página de captura",
      path: `/captura/${w.slug}`,
      hint: "URL própria para usar em campanhas e anúncios.",
    },
  ];

  return (
    <div className="max-w-4xl space-y-6">
    <form action={saveIntegrations} className={card}>
      <input type="hidden" name="webinar_id" value={id} />
      <input type="hidden" name="__redirect" value={`/admin/webinars/${id}/integracoes?salvo=1`} />

      {saved && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-300"
        >
          ✓ Integrações salvas.
        </p>
      )}

      <SectionTitle icon="grid" hint="Ligue e configure as integrações deste webinar.">
        Suas integrações
      </SectionTitle>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {INTEGRATIONS.map((it) => {
          const cfg = map[it.key] ?? {};
          return (
            <div key={it.key} className="rounded-xl border border-slate-800 bg-slate-900/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2.5 text-sm font-medium text-slate-200">
                  <span className={`grid h-7 w-7 place-items-center rounded-lg text-xs font-bold ${it.tint}`}>
                    {it.mono}
                  </span>
                  {it.name}
                </span>
                <span className={`h-2 w-2 rounded-full ${cfg.enabled ? "bg-emerald-400" : "bg-slate-600"}`} />
              </div>
              <Toggle
                name={`int_${it.key}_enabled`}
                defaultChecked={!!cfg.enabled}
                label={it.key === "whatsapp" ? "Exibir botão" : "Ativar"}
              />
              <input
                name={`int_${it.key}_value`}
                defaultValue={cfg.value ?? ""}
                placeholder={it.placeholder}
                className={`${input} text-xs`}
              />
              {it.hint && <p className="text-[11px] leading-snug text-slate-500">{it.hint}</p>}
            </div>
          );
        })}
      </div>

      {w.type === "unico" && (
        <section className="mt-8 border-t border-slate-800 pt-6" aria-labelledby="public-links-title">
          <h2 id="public-links-title" className="text-base font-semibold text-white">
            Links públicos do webinar único
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-400">
            Copie o link adequado para cada etapa da campanha. A entrada direta não cria
            inscrição; as visualizações entram nas métricas como anônimas.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {publicLinks.map((link) => (
              <div key={link.path} className="rounded-xl border border-slate-800 bg-slate-950/35 p-4">
                <p className="text-sm font-semibold text-slate-100">{link.name}</p>
                <p className="mt-1 min-h-10 text-xs leading-5 text-slate-500">{link.hint}</p>
                <code className="mt-3 block truncate rounded bg-slate-950 px-2 py-1.5 text-xs text-slate-300">
                  {link.path}
                </code>
                <div className="mt-3">
                  <PublicLinkActions
                    path={link.path}
                    pageName={link.name.toLowerCase()}
                    origin={leadOrigin}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <SubmitButton className={saveBtn}>Salvar rascunho</SubmitButton>
        <SubmitButton
          name="publish"
          value="1"
          pendingLabel="Publicando…"
          className="inline-flex items-center rounded-lg bg-emerald-400 px-6 py-2.5 font-semibold text-emerald-950 shadow-md shadow-emerald-950/30 transition hover:bg-emerald-300 active:scale-[0.98]"
        >
          Publicar webinar
        </SubmitButton>
      </div>
    </form>

    {/* Fora do formulário de integrações: o modal de confirmação tem o próprio form. */}
    <section className={card} aria-labelledby="preview-link-title">
      <h2 id="preview-link-title" className="text-base font-semibold text-white">
        Link de preview (uso interno)
      </h2>
      <p className="mt-1 text-sm leading-6 text-slate-400">
        Abre a aula a qualquer hora, com avanço e velocidade liberados, sem contar
        presença, chat nem cliques na oferta. Funciona para publicados e rascunhos.
        Não compartilhe com leads: quem tiver o link assiste a aula inteira.
      </p>

      {previewPath ? (
        <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-4">
          <code className="block truncate rounded bg-slate-950 px-2 py-1.5 text-xs text-slate-300">
            {previewPath}
          </code>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <PublicLinkActions path={previewPath} pageName="preview" origin={leadOrigin} />
            <ConfirmAction
              action={rotatePreviewCode}
              fields={{ webinar_id: id }}
              triggerClassName="rounded-lg border border-amber-500/40 px-3 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/10"
              trigger="Gerar novo código"
              title="Gerar novo código de preview?"
              description={
                <p>
                  O link de preview atual para de funcionar na hora. Use se ele vazou ou se
                  alguém que tinha acesso saiu da equipe.
                </p>
              }
              confirmLabel="Gerar novo código"
            />
          </div>
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-slate-700 bg-slate-950/40 px-4 py-3 text-sm text-slate-400">
          O link de preview aparece aqui depois que a migração{" "}
          <code className="text-slate-300">webinar_preview_code</code> for aplicada no banco.
        </p>
      )}
    </section>
    </div>
  );
}
