-- Relatório de Métricas por período: as consultas passaram a filtrar pelo
-- início da live em TODOS os webinars (antes liam a tabela inteira). Sem índice
-- por data, o filtro ainda varreria a tabela toda.
--
-- Só índices: nenhuma alteração de dados; seguro reaplicar.

create index if not exists watch_sessions_session_start_idx
  on public.watch_sessions (session_start);

create index if not exists registrations_scheduled_start_idx
  on public.registrations (scheduled_start_at);

-- Contagem de inscritos de uma live (detalhe): webinar + início.
create index if not exists registrations_webinar_start_idx
  on public.registrations (webinar_id, scheduled_start_at);

create index if not exists purchases_approved_session_start_idx
  on public.purchases (session_start)
  where event = 'PURCHASE_APPROVED';
