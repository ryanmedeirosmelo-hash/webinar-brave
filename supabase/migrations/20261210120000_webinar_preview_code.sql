-- Link de preview do painel: /sala/<slug>?preview=<preview_code>.
--
-- Antes, qualquer link pessoal virava replay livre com `?preview=1`. Agora o
-- preview exige um código próprio de cada webinar, gerado no banco e trocável
-- no painel (Integrações → "Gerar novo código"), o que invalida o link antigo.
--
-- O default é volátil: cada webinar existente recebe um código diferente
-- (128 bits do gen_random_uuid sem hífens, 32 caracteres hex).
-- A tabela continua sem policies de RLS: só o service_role (servidor) lê a coluna.

alter table public.webinars
  add column if not exists preview_code text not null
    default replace(gen_random_uuid()::text, '-', '');

alter table public.webinars
  drop constraint if exists webinars_preview_code_length;

alter table public.webinars
  add constraint webinars_preview_code_length
    check (char_length(preview_code) between 16 and 128);

comment on column public.webinars.preview_code is
  'Código do link de preview do painel (/sala/<slug>?preview=<código>). Segredo: nunca enviar ao navegador fora do painel.';
