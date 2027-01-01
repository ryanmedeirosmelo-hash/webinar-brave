# VSL — Etapa 1: player, coleta, analytics e API

Data: 01/01/2027. Desenho aprovado em conversa; especificação aprovada em 01/01/2027. Uso e publicação: [docs/vsl.md](../../vsl.md).

## Objetivo

Hospedar VSLs próprias, colar o player em qualquer página e medir o desempenho com uma API de leitura compatível com a Analytics API v1 do VTurb. Um dashboard que hoje lê o VTurb deve funcionar trocando o endereço base, o token e os IDs dos players.

Uso de um único dono: um painel, um token de API, sem contas de cliente.

### Etapas

1. **Base (este documento):** aba VSL, upload, player, coleta, analytics e 18 endpoints.
2. **Vendas:** botões, conteúdo oculto, atribuição de vendas da Hotmart, 5 endpoints (`/conversions/*`, `/clicks/*`).
3. **Testes:** A/B de vídeos e testes automáticos, 4 endpoints (`/comparison_groups/*`, `/headlines/stats_by_player`, `/turbo/stats_by_player`).
4. **Extras:** mini-ganchos, thumbnails de pausa, progresso inteligente, melhores horários e `/custom_metrics/list`.

### Fora da etapa 1

Botões, vendas, testes, headlines, importação do histórico do VTurb e API de gestão de vídeos. O VTurb deve continuar ligado até a etapa 2: antes dela não há venda atribuída ao vídeo. Exibir outro vídeo a robôs de revisão de anúncios (cloaking) não será feito em nenhuma etapa.

O webinar existente não muda. A VSL tem tabelas, rotas e player próprios.

## Componentes

| Parte | Responsabilidade | Depende de |
|---|---|---|
| Painel `/admin/vsl` | Listar, criar, configurar e analisar VSLs | Banco, Bunny, consultas |
| Integração Bunny | Criar vídeo, assinar upload, consultar processamento | API do Bunny Stream |
| Player `public/vsl/player.js` | Tocar o vídeo e emitir eventos | Configuração pública, hls.js |
| Coletor `POST /api/vsl/collect` | Validar e gravar lotes de eventos | Banco |
| Consultas (funções SQL) | Única fonte dos cálculos | Banco |
| API `/api/vsl/analytics/*` | Autenticar, validar e formatar no contrato do VTurb | Consultas |

Painel e API usam as mesmas funções SQL, para nunca mostrarem números diferentes.

## Painel

- **Lista:** nome, situação do vídeo, visualizações, plays, play rate, engajamento e retenção ao pitch nos últimos 7 dias.
- **Configurar:** nome, vídeo, pitch em `mm:ss`, cor, controles visíveis, autoplay (texto e posição do convite), continuar assistindo, domínios permitidos e código de incorporação.
- **Analytics:** filtro de período no fuso do painel, métricas, curva de retenção com o pitch marcado, evolução por dia, UTMs, país, dispositivo e ao vivo. Cliques, conversões e receita não aparecem no painel até a etapa 2.

Toda ação de gravação confere a sessão administrativa no servidor, como nas demais áreas. Excluir é arquivar: o player deixa de tocar e sai das listas, mas o histórico permanece.

## Vídeo no Bunny Stream

1. O servidor cria o vídeo no Bunny e devolve ao painel uma assinatura temporária.
2. O navegador envia o arquivo direto ao Bunny por upload retomável (`tus-js-client`, já instalado). O arquivo não passa pelo nosso servidor.
3. O painel consulta o processamento até ficar pronto e grava duração, proporção e playlist HLS.

A chave do Bunny fica só no servidor. Variáveis: `BUNNY_STREAM_LIBRARY_ID`, `BUNNY_STREAM_API_KEY` e a já existente `BUNNY_CDN_HOSTNAME`. Sem elas, o painel explica o que falta e aceita colar um link `.m3u8`; nesse caso a duração é lida pelo navegador no painel.

Trocar o vídeo de uma VSL que já tem sessões cria uma VSL nova. Misturar durações no mesmo histórico invalidaria a retenção.

## Player

```html
<vsl-player id="vsl-PLAYER_ID" style="display:block;width:100%"></vsl-player>
<script src="https://SEU-DOMINIO/vsl/player.js" async></script>
```

Elemento customizado com Shadow DOM, compilado por um passo de build próprio (esbuild) antes do `next build`. Também há uma página `/vsl/PLAYER_ID` para pré-visualizar e testar.

- **IDs:** 24 caracteres hexadecimais, como no VTurb.
- **Autoplay:** inicia mudo com um convite. Ao tocar, o vídeo volta ao início com som. A prévia muda não conta como play.
- **Continuar assistindo:** guarda o ponto no navegador e oferece continuar ou recomeçar.
- **Eventos:** `player:ready`, `video:play`, `video:pause`, `video:ended`, `video:timeupdate`, `fullscreen:enter`, `fullscreen:exit`, `pitch:time`, `smartautoplay:active` e `smartautoplay:inactive`.
- **Métodos e propriedades:** `play()`, `pause()`, `seek(segundos)`, `currentTime`, `duration`, `paused`, `volume`.

Scripts feitos para o VTurb precisam trocar o seletor `vturb-smartplayer` por `vsl-player`.

**Domínios:** a configuração e a coleta só aceitam os domínios cadastrados, com suporte a `*.dominio.com`. Lista vazia bloqueia tudo, exceto a pré-visualização. Isso impede incorporação casual; não impede download do vídeo.

## Coleta

### Identidade

- **Dispositivo:** UUID em `localStorage` do domínio da página.
- **Sessão:** UUID renovado após 30 minutos sem atividade. Recarregar a página na mesma sessão soma uma visualização, não uma sessão. O VTurb não publica sua regra de sessão; esta é a nossa definição.
- Com armazenamento bloqueado, os IDs valem só enquanto a página está aberta.

### Envio

Eventos: `viewed`, `started`, `paused`, `finished` e progresso. `started` é emitido no primeiro play com som de cada carregamento e a cada reinício após o fim; retomar de uma pausa não conta.

O player envia em lote a cada 10 segundos e ao pausar, terminar ou sair da página (`sendBeacon`). Cada evento tem UUID próprio; repetido é ignorado. Lote com falha volta para a fila (máximo de 200 eventos) e é reenviado com espera crescente. Falha na coleta nunca interrompe o vídeo.

### Validação

O coletor limita o corpo a 32 KB e 50 eventos, confere player, domínio, tipos e UUIDs, e limita a posição à duração do vídeo. O horário é o do servidor, ajustado pela idade do evento informada pelo player, limitada a 5 minutos. Robôs reconhecidos pelo user-agent são descartados.

Parâmetros da URL são gravados com a sessão: até 30 chaves, 200 caracteres por valor. Se a pessoa volta na mesma sessão com outro valor, vale o último, como no VTurb. Chaves de dados pessoais (`email`, `phone`, `telefone`, `name`, `nome`, `cpf` e variações) são descartadas. O IP não é gravado. País vem dos cabeçalhos da hospedagem e é gravado pelo nome em inglês (`Brazil`), como no VTurb.

## Banco

| Tabela | Conteúdo |
|---|---|
| `vsl_players` | `id`, nome, provedor e ID do vídeo, playlist, duração, pitch, configurações, domínios, situação, datas |
| `vsl_sessions` | sessão, player, dispositivo, domínio, parâmetros, país, aparelho, sistema, navegador, maior posição em segundos, início, última atividade |
| `vsl_events` | UUID do evento, player, sessão, dispositivo, tipo, posição, horário |
| `vsl_api_usage` | chamadas da API por minuto |

A maior posição só aumenta. Progresso atualiza a sessão e não cria linha em `vsl_events`, o que mantém poucas linhas por visita. Uma função SQL grava cada lote numa única transação. RLS ligado e acesso apenas pela `service_role`, seguindo o projeto.

## Cálculos

| Métrica | Regra |
|---|---|
| `total_*` / `_session_uniq` / `_device_uniq` | Eventos / sessões distintas / dispositivos distintos no período |
| `play_rate` | Plays por dispositivo ÷ visualizações por dispositivo × 100 |
| `engagement_rate` | Média da maior posição das sessões com play, em passos de 5 segundos, ÷ duração × 100 |
| `total_over_pitch` / `total_under_pitch` | Sessões com play que chegaram / não chegaram ao pitch, pelo segundo exato |
| `over_pitch_rate` | Chegaram ÷ (chegaram + não chegaram) × 100; 100 quando há sessões e o pitch é 0 |
| Ao vivo | Sessões com atividade na janela, 1 minuto por padrão |

Eventos contam no dia em que ocorreram; posição e pitch, no dia de início da sessão. Divisão por zero resulta em zero. Percentuais são truncados em duas casas, não arredondados. Únicos e taxas de um período são sempre recalculados, nunca somados dia a dia.

## API

Base: `https://SEU-DOMINIO/api/vsl/analytics`. Cabeçalhos: `X-Api-Token`, `X-Api-Version: v1` e `User-Agent`. O token fica em `VSL_API_TOKEN`; sem essa variável a API responde 401.

| Grupo | Endpoints |
|---|---|
| Players | `GET /players/list` |
| Sessões | `POST /sessions/stats`, `/sessions/stats_by_day`, `/sessions/stats_by_field`, `/sessions/stats_by_field_by_day`; `GET /sessions/live_users` |
| Tempo | `POST /times/user_engagement`, `/times/user_engagement_by_day`, `/times/user_engagement_by_field`, `/times/user_engagement_by_traffic_origin` |
| Eventos | `POST /events/total_by_company`, `/events/total_by_company_players`, `/events/total_by_company_day`, `/events/leaderboard` |
| Origem | `POST /traffic_origin/stats`, `/traffic_origin/stats_by_day`, `/traffic_origin/valid_utms` |
| Cota | `GET /quota/usage` |

### Compatibilidade

- Nomes de campos e parâmetros idênticos. Onde o OpenAPI do VTurb e os guias divergem, valem os guias: `traffic_origin/stats` e `valid_utms` devolvem listas, e `user_engagement_by_traffic_origin` devolve lista com `totalUsers`.
- Taxas de `/sessions/stats` e `/sessions/stats_by_day` saem como texto (`"29.62"`), exceto `overall_conversion_rate`, que é número. Em `/traffic_origin/*` saem como número, com `engagement_rate` inteiro.
- O guia não mostra o formato real de `/sessions/stats_by_field*`. Usaremos lista com números e confirmaremos com uma resposta real antes de dar o endpoint por compatível.
- Datas `YYYY-MM-DD HH:MM:SS` no `timezone` recebido, UTC por padrão. `/events/total_by_company` sempre lê em UTC.
- Cliques, conversões e valores existem nas respostas e valem zero até a etapa 2.
- `company_id` é aceito em `/events/leaderboard` e ignorado, pois há um único dono.
- Endpoints das próximas etapas respondem 404.

### Erros

`400` parâmetro inválido; `401` token ausente ou errado; `403` sem `User-Agent`; `404` rota ou versão desconhecida; `429` acima de 120 chamadas por minuto, com `details.resets_at`; `504` consulta acima do tempo limite. Player desconhecido devolve `200` com zeros ou lista vazia, como no VTurb.

## Testes e aceite

1. **Contrato:** cada endpoint comparado aos exemplos publicados, incluindo tipos, texto versus número e truncamento.
2. **Banco:** cenário pequeno com resultado calculado à mão: recarga, dois dispositivos, evento repetido, progresso fora de ordem, virada de dia no fuso e pitch zero. Executado em transação com rollback, como os testes existentes.
3. **Coletor:** domínio não permitido, lote grande, posição impossível, robô e dados pessoais na URL.
4. **Navegador:** autoplay mudo, play com som, continuar assistindo, saída da página e coletor fora do ar com o vídeo tocando. Chromium e WebKit no automático; iPhone e Android reais antes de publicar.
5. **Comparação real:** dividir o tráfego de uma VSL entre VTurb e player próprio, com pelo menos 1.000 visualizações únicas em cada. Diferença acima de 5 pontos em play rate, engajamento ou retenção ao pitch deve ser investigada antes de migrar.

## Publicação

1. Criar a biblioteca no Bunny e configurar as variáveis.
2. Aplicar a migração no Supabase.
3. Publicar o aplicativo.
4. Criar uma VSL de teste e validar player, painel e API em uma página real.

A migração só cria objetos novos; reverter o aplicativo não afeta o webinar.

## Referências

- Analytics API do VTurb: https://docs.vturb.com/en/docs/reference/analytics
- Eventos do player: https://docs.vturb.com/en/docs/reference/player/api/events
