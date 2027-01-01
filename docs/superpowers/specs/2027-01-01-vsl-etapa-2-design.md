# VSL, etapa 2: cliques e vendas

Situação: aprovada em 01/01/2027. Botões, conteúdo oculto, cliques e código no link estão prontos; vendas dependem da etapa zero. Continua a [etapa 1](2027-01-01-vsl-etapa-1-design.md).

## Objetivo

Responder, para cada VSL e cada UTM: quantas pessoas clicaram para comprar, quantas compraram, quanto entrou e em que segundo do vídeo elas clicaram. A API passa a devolver esses números nos campos que hoje valem zero, com as regras do VTurb.

## Situação encontrada em 01/01/2027

- As 29 ofertas dos webinars vendem pela Hotmart. Por isso a etapa 2 atende só a Hotmart.
- A tabela `purchases` está vazia, embora os webinars tenham 1.477 cliques em ofertas nos últimos 30 dias. Uma compra de teste foi aceita pelo banco e desfeita. A falha está antes dele: o webhook não está cadastrado na Hotmart, aponta para outro endereço ou é recusado por token errado.
- 28 das 29 ofertas usam `sck` com valores próprios, como `webinar-natal`. A VSL não pode ocupar esse campo.
- O botão do webinar abre o link exato cadastrado, sem rastreio, por decisão do projeto e com teste que a protege. Isso não muda.

## Etapa zero: uma venda real chegando

Antes de programar a atribuição:

1. Cadastrar o webhook na Hotmart (versão 2.0.0, todos os produtos) em `https://SEU-DOMINIO/api/hotmart`, com os eventos de compra aprovada, reembolso e chargeback, e `HOTMART_HOTTOK` na Vercel.
2. Abrir um checkout com códigos diferentes em `src`, `sck` e `xcod` e concluir uma compra real de valor baixo.
3. Ler o que foi gravado em `purchases.raw`.

Isso decide, com dados, três pontos que não consegui confirmar na documentação da Hotmart: quais parâmetros voltam no webhook, se o código chega inteiro e em que moeda vem uma venda internacional. Botões e cliques não dependem dessa etapa e podem ser programados antes.

## Botões

Até três por VSL, configurados no painel:

- **Posição:** abaixo do vídeo ou dentro dele.
- **Momento:** segundo em que aparece, com a opção de usar o pitch.
- **Conteúdo:** texto, link, cor de fundo e do texto, pulsar, mesma aba ou nova.
- **Próximas visitas:** quem já viu o botão volta a vê-lo desde o início. Ligado por padrão.

**Conteúdo oculto:** o painel aceita um seletor, como `.oferta`, e um momento. A página deixa o elemento com `display: none` e o player o revela na hora certa, com a mesma regra de próximas visitas.

O momento segue a posição do vídeo, não o relógio. A prévia muda não revela nada.

## Cliques

Contam como clique:

- os botões do player;
- links da página para `pay.hotmart.com`;
- qualquer elemento com a classe `vsl-click`.

A classe `vsl-ignore` exclui um elemento. O player acompanha também links inseridos depois do carregamento. O clique é um evento `clicked`, com a posição do vídeo, enviado na hora por `sendBeacon`, pois a pessoa está saindo da página.

Fica fora: checkout dentro de iframe ou de janela da Hotmart na própria página. O player não alcança esses elementos.

## Código da venda

No clique, o link recebe um código no formato `vsl_PLAYER_SESSÃO_SEGUNDO`, com cerca de 70 caracteres. É o tamanho aproximado do que o VTurb já envia à Hotmart. O código basta para atribuir a venda mesmo que o evento de clique se perca.

- **Parâmetro:** um por conta, em `VSL_CONVERSION_PARAM`: `xcod`, `src` ou `sck`. Proposta inicial: `xcod`, sujeita à etapa zero. Se a Utmify estiver em uso, o VTurb recomenda `src`, pois ela ocupa `xcod` e `sck`.
- **VTurb em paralelo:** os dois precisam de parâmetros diferentes.
- **Nada é sobrescrito:** se o link já traz o parâmetro escolhido, ele fica como está, o clique conta e o painel avisa que as vendas daquele link não serão atribuídas.
- **UTMs:** as da página são copiadas para o checkout quando o link não as tem.

Páginas que montam o link por código próprio usam `player.urlUpdater(url)`, como no VTurb.

## Vendas

`/api/hotmart` continua sendo o único webhook. Para cada evento:

1. Confere o token. **Muda:** sem `HOTMART_HOTTOK` configurado, passa a recusar; hoje aceita qualquer envio, o que permitiria inventar vendas.
2. Procura o código da VSL em todos os textos do payload, sem depender do nome do campo.
3. Com código, grava em `vsl_sales` e não tenta atribuir a venda a um webinar pelo e-mail. Sem isso, a mesma venda contaria nos dois lugares.
4. Sem código, segue a regra atual do webinar.

A compra continua gravada em `purchases`, com o payload. `vsl_sales` não guarda nome nem e-mail.

| Campo de `vsl_sales` | Conteúdo |
|---|---|
| `transaction_id` | chave; reenvio não duplica |
| `player_id`, `session_id`, `device_id` | origem da venda |
| `position`, `clicked_at` | segundo e horário do clique; sem evento de clique, usa o código e o horário da venda |
| `sold_at` | horário da aprovação |
| `amount_cents`, `currency` | valor e moeda recebidos |
| `kind` | `initial`, `bump` ou `renewal` |
| `status` | `approved`, `refunded` ou `chargeback` |

Os eventos podem chegar fora de ordem: uma aprovação atrasada não desfaz um reembolso. Código de player inexistente ou sessão desconhecida não gera venda na VSL e aparece na lista de não atribuídas.

## Cálculos

| Métrica | Regra |
|---|---|
| `total_clicked*` | Cliques / sessões distintas / dispositivos distintos |
| `total_conversions` | Sessões com venda inicial |
| `overall_conversion_rate` | `total_conversions` ÷ plays por dispositivo × 100 |
| `total_amount_*` | Soma em centavos por moeda, com order bump |

- **Dia da venda:** o do clique, como no VTurb. Pix pago dias depois altera um dia passado. Em `/traffic_origin/*` vale o dia da aprovação, também como no VTurb.
- **Renovações de assinatura** ficam gravadas e fora das contas: não foram geradas por uma nova visita.
- **Reembolsos:** a API devolve o valor bruto, pois o VTurb só recebe compras aprovadas e a comparação precisa bater. O painel mostra bruto, devolvido e líquido.
- **Outras moedas:** a API só tem campos para dólar, real e euro. Parte das ofertas é em espanhol e pode gerar vendas em outras moedas. O painel lista cada uma separadamente; nada é convertido nem somado entre moedas.

## Painel

- Nova área **Botões** na configuração da VSL.
- **Analytics:** cliques, taxa de clique, vendas, conversão, receita e receita por visualização única. Cliques e vendas aparecem sob a curva de retenção, na mesma escala de tempo. As tabelas de UTM ganham vendas e receita.
- **Saúde do rastreio:** última venda recebida, vendas com e sem código nos últimos 7 dias e links com parâmetro ocupado. Assim uma falha como a atual aparece em dias, não em meses.

## API

Cinco endpoints novos, somando 23: `POST /conversions/stats_by_day`, `/conversions/video_timed`, `/conversions/active_platforms`, `/clicks/total_by_company_timed` e `/clicks/total_by_company_day`. Os campos de venda dos endpoints atuais deixam de ser zero, e `clicked` passa a funcionar em `/events/*`.

A documentação do VTurb não mostra uma resposta real de `/conversions/active_platforms`, e o esquema publicado de `/conversions/stats_by_day` parece genérico. Os dois serão dados por compatíveis só depois de comparados com respostas da sua conta.

## Fora da etapa 2

Teste A/B de botões (etapa 3), outras plataformas de venda, botão com HTML ou imagem própria, rolagem automática, envio de conversões a Meta e Google, upsell de um clique e importação de vendas antigas.

## Verificação

1. **Banco:** cenário com resultado calculado à mão: clique repetido, bump, renovação, reembolso antes da aprovação, reenvio, moedas diferentes, Pix pago em outro dia.
2. **Webhook:** token ausente e errado, payload real da etapa zero sem dados pessoais, venda sem código, e venda de VSL cujo e-mail também está inscrito em um webinar.
3. **Navegador:** botão no segundo certo, próxima visita, conteúdo oculto, link inserido depois, parâmetro ocupado, nova aba.
4. **Webinar:** os testes atuais continuam passando, inclusive o do link exato.
5. **Real:** uma compra de ponta a ponta. Depois, tráfego dividido com o VTurb até pelo menos 30 vendas de cada lado, conferindo cada player com as vendas da própria Hotmart. Trinta vendas mostram se o rastreio funciona, não qual vídeo converte mais.

## Ordem de entrega

1. Botões, conteúdo oculto e cliques.
2. Etapa zero, em paralelo, com a sua conta Hotmart.
3. Webhook, vendas, cálculos e API.
4. Painel e saúde do rastreio.
