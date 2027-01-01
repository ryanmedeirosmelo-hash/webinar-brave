# VSL

Hospeda vídeos de venda, entrega um player para qualquer página e mede o desempenho. A API de leitura segue o contrato da Analytics API v1 do VTurb. Regras e decisões: [especificação da etapa 1](superpowers/specs/2027-01-01-vsl-etapa-1-design.md).

## Colocar no ar

1. No Bunny, crie uma biblioteca em **Stream**. Em **API**, copie o ID da biblioteca, a chave e o CDN Hostname.
2. Na Vercel, configure e publique de novo:

   | Variável | Valor |
   |---|---|
   | `BUNNY_STREAM_LIBRARY_ID` | ID da biblioteca |
   | `BUNNY_STREAM_API_KEY` | chave da biblioteca |
   | `BUNNY_CDN_HOSTNAME` | `vz-….b-cdn.net`; se já existir para outra biblioteca, use `ID=host,ID=host` |
   | `VSL_API_TOKEN` | valor aleatório, por exemplo de `openssl rand -hex 32` |

3. Aplique `supabase/migrations/20270101155116_vsl.sql`. Ela só cria objetos novos.
4. No painel, abra **VSL**, crie uma, envie o vídeo, cadastre o domínio da página e cole o código.

Se a biblioteca do Bunny tiver "Allowed domains" preenchido, inclua nela os domínios das páginas e o do painel. Com "Block direct URL file access" ligado, o vídeo não toca.

## Trocar o VTurb em um dashboard

- Base: `https://SEU-DOMINIO/api/vsl/analytics` no lugar de `https://analytics.vturb.com`.
- `X-Api-Token`: o valor de `VSL_API_TOKEN`. `X-Api-Version: v1` e `User-Agent` continuam obrigatórios.
- `player_id`: os IDs novos, em `GET /players/list`.

```bash
curl -X POST 'https://SEU-DOMINIO/api/vsl/analytics/sessions/stats_by_day' \
  -H "X-Api-Token: $VSL_API_TOKEN" -H 'X-Api-Version: v1' -H 'User-Agent: dashboard/1.0' \
  -H 'Content-Type: application/json' \
  -d '{"player_id":"ID","start_date":"2027-01-01 00:00:00","end_date":"2027-01-07 23:59:59","timezone":"America/Sao_Paulo"}'
```

Cliques, conversões e valores vêm zerados até a etapa 2. O limite é de 120 chamadas por minuto.

Pontos em que a documentação do VTurb não é conclusiva, a conferir com respostas reais: `/sessions/stats_by_field` e `_by_day` (usamos lista, com taxas numéricas), os valores de `device_type` (`mobile`, `desktop`, `tablet`) e `leaderboard_name`.

## Eventos na página

Trocando o seletor, scripts feitos para os eventos do VTurb funcionam:

```js
document.querySelector("vsl-player").addEventListener("pitch:time", () => {
  document.querySelector("#oferta").hidden = false;
});
```

Métodos: `play()`, `pause()`, `seek(segundos)`, `fullscreen()`. Propriedades: `currentTime`, `duration`, `paused`, `volume`.

## Desenvolvimento

- `src/vsl-player/` vira `public/vsl/player.js` e `hls.js` no início de `pnpm dev` e `pnpm build`. Depois de editar com o servidor aberto, rode `pnpm vsl:player`.
- `src/lib/vsl/contract.ts` tem o contrato da API; os cálculos ficam nas funções SQL da migração. Painel e API usam as mesmas.
- `pnpm test` roda a migração em um Postgres embutido, sem tocar em banco real.
