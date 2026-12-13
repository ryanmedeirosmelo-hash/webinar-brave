import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/server";
import { listChatMessages } from "@/lib/chat-messages";
import {
  addChatMessage,
  deleteChatMessage,
  generateChat,
  clearChat,
} from "@/app/admin/actions";
import { input, label, card, saveBtn } from "../_steps";
import { ChatImportForm } from "./ChatImportForm";
import { toggleChatCapture, importCapturedChat } from "@/app/admin/chat-capture";
import { ConfirmAction } from "@/components/ConfirmAction";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

function hhmmss(total: number) {
  const h = String(Math.floor(total / 3600)).padStart(2, "0");
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

export default async function StepChat({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ chatPage?: string }>;
}) {
  const [{ id }, { chatPage }] = await Promise.all([params, searchParams]);
  const chatPath = `/admin/webinars/${id}/chat`;
  const requestedPage = Number(chatPage ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 1_000_000
    ? requestedPage
    : 1;
  const from = (page - 1) * PAGE_SIZE;
  const supabase = supabaseAdmin();
  const { data: wb } = await supabase.from("webinars").select("id, chat_capture_enabled, timezone").eq("id", id).single();
  if (!wb) notFound();

  const [{ data: captured, error: captureError }, { data: chat, count, error: chatError }] = await Promise.all([
    supabase.from("captured_chat_messages").select("id, author_name, message, at_seconds, session_start, imported_at")
      .eq("webinar_id", id).gt("created_at", new Date(Date.now() - 7 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(500),
    listChatMessages(supabase, id, from, PAGE_SIZE, true),
  ]);
  const messages = chat ?? [];
  const total = count ?? 0;
  if (page > 1 && (chatError?.code === "PGRST103" || (!chatError && messages.length === 0))) {
    redirect(chatPath);
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      {/* Configurar */}
      <div className="space-y-4">
        <h2 className="font-semibold text-white">Configure seu chat</h2>


        <div className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-white">Salvar mensagens dos participantes</h3>
            <form action={toggleChatCapture}>
              <input type="hidden" name="webinar_id" value={id} />
              <input type="hidden" name="enabled" value={String(!wb.chat_capture_enabled)} />
              <button role="switch" disabled={!!captureError} aria-checked={!!wb.chat_capture_enabled} className={`rounded-full px-3 py-1 text-sm font-medium disabled:opacity-50 ${wb.chat_capture_enabled ? "bg-emerald-600 text-white" : "bg-slate-700 text-slate-200"}`}>{wb.chat_capture_enabled ? "Ativado" : "Desativado"}</button>
            </form>
          </div>
          <p className="mt-2 text-sm text-slate-400">Guarde mensagens reais por 7 dias. Selecione quais reutilizar sem o nome do participante, identificadas como mensagens de sessões anteriores.</p>
          {captureError && <p role="alert" className="mt-2 text-sm text-amber-400">Não foi possível acessar o armazenamento de mensagens. Verifique a configuração do banco.</p>}
          <p className="mt-2 text-xs text-slate-400">Revise o conteúdo antes de importar e não selecione mensagens com dados pessoais. Mensagens adicionadas ao roteiro permanecem nele até serem removidas.</p>
          <form action={importCapturedChat} className="mt-4 space-y-3">
            <input type="hidden" name="webinar_id" value={id} />
            <h4 className="text-sm font-medium text-white">Mensagens capturadas ({captured?.length ?? 0})</h4>
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {(captured ?? []).map(m => <label key={m.id} className="flex items-start gap-2 rounded-lg border border-slate-800 p-2 text-sm text-slate-200">
                <input type="checkbox" name="message_id" value={m.id} disabled={!!m.imported_at} className="mt-1" />
                <span className="min-w-0 break-words"><span className="text-xs text-slate-400">{hhmmss(m.at_seconds)} · {new Date(m.session_start).toLocaleString("pt-BR", { timeZone: wb.timezone })} · {m.author_name}{m.imported_at ? " · Adicionada" : ""}</span><br />{m.message}</span>
              </label>)}
              {!captured?.length && <p className="text-sm text-slate-500">Nenhuma mensagem capturada ainda.</p>}
            </div>
            <button className={saveBtn} disabled={!captured?.some(m => !m.imported_at)}>Adicionar selecionadas ao chat</button>
          </form>
        </div>

        {/* IA */}
        <div className={`${card} border-[#cbad78]/30`}>
          <span className="inline-block rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white mb-2">
            Novidade
          </span>
          <h3 className="font-semibold text-white">Automação Inteligente de Chat</h3>
          <p className="text-sm text-slate-400 mb-3">
            Gere mensagens automáticas e simule engajamento no chat do seu webinar.
          </p>
          <form action={generateChat} className="flex items-center gap-2">
            <input type="hidden" name="webinar_id" value={id} />
            <input name="count" type="number" defaultValue={30} min={1} max={120} className={`${input} w-20`} />
            <button className="flex-1 rounded-lg bg-gradient-to-b from-[#d9bd8a] to-[#c3a267] hover:from-[#e3cfa0] hover:to-[#cbad78] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-900/30 transition">
              Gerar Chat com IA
            </button>
          </form>
        </div>

        {/* Via arquivo */}
        <details className={card}>
          <summary className="cursor-pointer font-medium text-slate-200">Importe mensagens da planilha</summary>
          <ChatImportForm webinarId={id} />
        </details>

        {/* Individual */}
        <details className={card}>
          <summary className="cursor-pointer font-medium text-slate-200">Crie o chat individual</summary>
          <form action={addChatMessage} className="mt-3 flex flex-wrap gap-2 items-end">
            <input type="hidden" name="webinar_id" value={id} />
            <div className="w-24">
              <label className={label}>Seg.</label>
              <input name="at_seconds" type="number" defaultValue={0} className={input} />
            </div>
            <div className="w-40">
              <label className={label}>Autor</label>
              <input name="author_name" placeholder="Ana Souza" className={input} />
            </div>
            <div className="flex-1 min-w-[140px]">
              <label className={label}>Mensagem</label>
              <input name="message" placeholder="Boa noite!" className={input} required />
            </div>
            <button className="rounded-lg bg-slate-700 hover:bg-slate-600 px-4 py-2 text-sm text-white">+ Add</button>
          </form>
        </details>

        <div className="flex justify-end">
          <Link href={`/admin/webinars/${id}/vendas`} className={saveBtn}>Continuar ›</Link>
        </div>
      </div>

      {/* Prévia */}
      <div className={card}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-white">Prévia do chat{!chatError && ` (${total.toLocaleString("pt-BR")})`}</h2>
          {total > 0 && (
            <ConfirmAction
              action={clearChat}
              fields={{ webinar_id: id }}
              triggerClassName="text-sm text-red-400 hover:text-red-300"
              trigger="Excluir todo o chat"
              title="Excluir todo o chat?"
              description={
                <p>
                  As {total.toLocaleString("pt-BR")} mensagens deste webinar serão apagadas. Para recuperar, será preciso
                  importar a planilha de novo.
                </p>
              }
              confirmLabel="Excluir mensagens"
            />
          )}
        </div>
        <ul className="space-y-1.5 max-h-[460px] overflow-y-auto">
          {messages.map((m) => (
            <li key={m.id} className="flex items-center gap-3 text-sm border-b border-slate-800/60 pb-1.5">
              <span className="w-16 shrink-0 tabular-nums text-[#cbad78]">{hhmmss(m.at_seconds)}</span>
              <span className="font-medium text-slate-300 shrink-0">{m.author_name}</span>
              <span className="flex-1 text-slate-200 truncate">{m.message}</span>
              <form action={deleteChatMessage}>
                <input type="hidden" name="id" value={m.id} />
                <input type="hidden" name="webinar_id" value={id} />
                <button className="text-red-400 hover:text-red-300">✕</button>
              </form>
            </li>
          ))}
          {chatError && <li role="alert" className="text-sm text-red-300">Não foi possível carregar a prévia do chat. Atualize a página para tentar de novo.</li>}
          {!chatError && messages.length === 0 && <li className="text-sm text-slate-500">Sem mensagens ainda.</li>}
        </ul>
        {!chatError && total > PAGE_SIZE && (
          <nav aria-label="Páginas da prévia do chat" className="mt-4 flex items-center justify-between gap-2 text-sm">
            {page > 1 ? (
              <Link className="text-[#cbad78] hover:underline" href={page === 2 ? chatPath : `${chatPath}?chatPage=${page - 1}`}>‹ Anterior</Link>
            ) : <span />}
            <span className="text-slate-400">{from + 1}–{from + messages.length} de {total.toLocaleString("pt-BR")}</span>
            {from + messages.length < total ? (
              <Link className="text-[#cbad78] hover:underline" href={`${chatPath}?chatPage=${page + 1}`}>Próxima ›</Link>
            ) : <span />}
          </nav>
        )}
      </div>
    </div>
  );
}
