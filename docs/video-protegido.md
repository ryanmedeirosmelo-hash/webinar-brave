# Vídeo protegido (Bunny Stream)

## O que mudou

Antes, a URL `.m3u8` do Bunny ia **dentro do HTML** das páginas públicas
(sala, entrada direta, landing). Qualquer pessoa — inscrita ou não, a qualquer
hora — podia copiar o link e assistir ou baixar a aula inteira com `ffmpeg`/
`yt-dlp`. O link nunca expirava.

Agora:

1. **A página não leva mais a URL do vídeo.** Ela só sabe se existe vídeo e de
   que tipo (para pré-carregar o player).
2. **O player pede a URL ao servidor** (`getVideoUrl`, em
   `src/app/actions/video.ts`) a partir de 60 s antes do início. O servidor só
   entrega o link dentro da janela da sessão:

   | Acesso | Quem | Janela |
   | --- | --- | --- |
   | Link pessoal (`/watch/<token>`) | inscrito | 2 min antes → fim + 30 min (24 h nos webinars com retomada de progresso) |
   | Sala pública (`/sala`, `/entrar`, landing) | qualquer pessoa | mesma janela, só para um horário real de sessão do webinar |
   | Preview do painel (`/sala/<slug>?preview=<código>`) | equipe | 2 h a partir de agora (ou a duração + 30 min, o que for maior) |
   | Rascunho (`/rascunho`) | admin logado | idem |

3. **Com `BUNNY_TOKEN_KEY` configurada, o link é assinado** (Token
   Authentication do CDN do Bunny) e **expira no fim da janela**. Copiar o link
   depois disso não adianta: o CDN responde 403.

Sem `BUNNY_TOKEN_KEY` o item 3 fica desligado: o link sai sem assinatura, mas os
itens 1 e 2 já valem (ninguém pega o link fora do horário pelo HTML).

## O que isso NÃO impede

- Quem está na sessão consegue gravar a tela ou baixar o vídeo **enquanto o
  link vale**. Nenhum player web impede isso por completo; para isso existe DRM
  (MediaCage do Bunny), que custa mais e não toca em todo navegador.
- A sala pública continua aberta sem cadastro no horário da aula (decisão de
  produto já aceita).

## Como ligar a assinatura (passo a passo)

> ⚠️ **Valide antes numa biblioteca de teste.** A assinatura foi implementada a
> partir do exemplo oficial em Node do Bunny (token SHA-256 com `token_path`
> de diretório, no formato `/bcdn_token=.../`). O Bunny também documenta um
> formato mais novo. Se ligar direto na biblioteca de produção e o formato não
> bater, **todas as aulas param de tocar** até o rollback.

### 1. Teste numa biblioteca separada

1. No Bunny: **Stream → Add Video Library** → crie `teste-token`.
2. Suba um vídeo curto nela.
3. Na biblioteca: **Security** (ou a zona de CDN dela: **CDN → Security →
   Token Authentication**) → ative **Token Authentication** e copie a
   **chave** (*Token Authentication Key*).
4. Num ambiente de **preview** da Vercel (não produção):
   - `BUNNY_TOKEN_KEY` = chave copiada (variável **secreta**, sem
     `NEXT_PUBLIC_`).
   - `BUNNY_CDN_HOSTNAME` = inclua o hostname da biblioteca de teste
     (ex.: `738159=vz-prod.b-cdn.net,999999=vz-teste.b-cdn.net`).
5. Crie um webinar de rascunho apontando para o vídeo de teste e abra o
   **link de preview** (Integrações → Link de preview).
6. Confira no DevTools → Network:
   - a playlist e os segmentos `.ts` respondem **200**;
   - a URL tem `/bcdn_token=...&expires=...` no caminho;
   - trocando um caractere do token, o CDN responde **403**.
7. Se der 403 com o token correto, **não ligue em produção**: o formato
   precisa ser ajustado em `src/lib/bunny-token.ts`.

### 2. Produção (fora do horário de aula)

Ordem importa — inverter derruba as aulas:

1. **Deploy do código** (este PR) com `BUNNY_TOKEN_KEY` **vazia**. Nada muda
   para o espectador.
2. Confira se nenhuma aula está ao vivo nem começa nos próximos 30 min.
3. No Bunny, na biblioteca de produção: ative **Token Authentication** e copie
   a chave.
4. Na Vercel (Production): crie `BUNNY_TOKEN_KEY` com a chave e faça
   **Redeploy** (variável nova só vale após novo deploy).
5. Teste: link de preview, uma sala pública no horário e um link pessoal.

Entre os passos 3 e 4 os vídeos ficam sem tocar (o CDN exige token e o
servidor ainda não assina). Faça os dois em sequência, fora do horário.

### Rollback

1. No Bunny: desative **Token Authentication** da biblioteca → os links sem
   assinatura voltam a tocar na hora.
2. Na Vercel: apague `BUNNY_TOKEN_KEY` e faça redeploy.

### Trocar a chave (se vazar)

No Bunny, gere uma nova chave, atualize `BUNNY_TOKEN_KEY` na Vercel e faça
redeploy, em sequência e fora do horário. Links assinados com a chave antiga
param de valer.

## Link de preview do painel

- Fica em **Webinar → Integrações → Link de preview (uso interno)**, para
  qualquer tipo de webinar.
- Formato: `/sala/<slug>?preview=<código>`. O código é próprio de cada webinar
  (128 bits aleatórios), conferido no servidor em tempo constante.
- Abre a aula com avanço e velocidade liberados, sem contar presença, chat,
  clique em oferta nem pixels de marketing.
- **Gerar novo código** invalida o link anterior na hora.
- Código errado: a página se comporta como a sala normal.
- O antigo `?preview=1` no link pessoal (`/watch/<token>`) foi removido — ele
  virava replay livre para qualquer inscrito.

### Banco

A coluna vem da migração `supabase/migrations/20261210120000_webinar_preview_code.sql`.
Aplique **antes** do deploy. Sem ela, o painel mostra um aviso no lugar do link e
o preview não abre; o resto do site funciona normalmente.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `src/app/actions/video.ts` | Server Action que valida o acesso e a janela e devolve a URL |
| `src/lib/video-window.ts` | Janelas de acesso (antes/depois da sessão, retomada, preview) |
| `src/lib/video-playback.ts` | Dica sem URL para a página; URL assinada para o player |
| `src/lib/bunny-token.ts` | Assinatura do Token Authentication do Bunny |
| `src/lib/preview-code.ts` | Geração e comparação do código de preview |
| `src/lib/time.ts` → `isSessionStart` | Confere se um horário pedido é uma sessão real do webinar |
