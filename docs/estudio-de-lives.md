# Estúdio de Lives

O painel administrativo do Webinar Brave agenda transmissões. O Supabase guarda o vídeo e a fila. Um container na VPS usa o Live Producer do Instagram e envia o vídeo por RTMPS.

A primeira validação usa duas lives em Prática no ambiente de teste. O perfil do navegador fica em um volume da VPS para reaproveitar a sessão do Instagram.

## Ambiente de teste

1. Aplique a migração `20261209201114_estudio_de_lives.sql` no Supabase de teste. Ela cria a tabela `estudio_live_jobs` e o bucket privado `estudio-lives`. Confira se o limite de upload do projeto comporta os vídeos.
2. No ambiente **Preview** do Vercel, configure `NEXT_PUBLIC_SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` do Supabase de teste. Ajuste `ESTUDIO_LIVES_ENABLED=true` e `ESTUDIO_WORKER_TOKEN` com um token aleatório de pelo menos 32 caracteres. Deixe `ESTUDIO_ALLOW_PUBLIC=false` até validar as transmissões.
3. Na VPS, copie `deploy/estudio/.env.example` para `deploy/estudio/.env`. Use a URL HTTPS do Preview, o mesmo token e os dados da chave permanente. A VPS recebe URLs temporárias de download e usa apenas o token do Estúdio para consultar a fila.

## Sessão do Instagram na VPS

Execute os comandos abaixo em `deploy/estudio` na VPS.

```sh
docker compose stop worker
docker compose --profile login up --build login
```

Abra um túnel SSH para o VNC com `ssh -L 5900:127.0.0.1:5900 usuario@vps` e conecte o cliente VNC em `127.0.0.1:5900`. Entre na conta do Instagram pelo navegador remoto e conclua as verificações solicitadas. Feche a sessão VNC e pare o container de login antes de iniciar o worker.

```sh
docker compose --profile login stop login
docker compose up -d --build worker
docker compose logs -f worker
```

O Preview precisa permitir o acesso do worker pela URL configurada. Use um ambiente de teste com acesso por HTTPS e mantenha as páginas do Estúdio protegidas pelo login administrativo.

## Roteiro de validação

Abra **Estúdio de Lives** em `/admin/estudio` e envie um MP4 ou MOV. Agende duas lives em Prática e confirme o encerramento e o fechamento da tela da primeira antes do início da segunda. Teste editar, duplicar, cancelar e transmitir agora com a mesma fila. Se o Instagram pedir login novamente, pare o worker e repita a sessão de login remoto.

A fila permite uma transmissão por vez. Se o Instagram não confirmar o encerramento, o status **Precisa de atenção** pausa novas transmissões. Confira a conta, encerre a live se necessário e use **Liberar fila**. Se a VPS cair no meio da live e o registro ficar **Em andamento**, um administrador deve conferir que a live acabou antes de fechar o registro no banco. A fila mantém esse registro como ativo para evitar uma segunda transmissão acidental.

## Escolha de onde executar a live

No agendamento, selecione **VPS** ou **Extensão do Chrome** em **Executar por**. Agendamentos anteriores continuam com VPS. Editar e duplicar preservam a escolha. Uma live roda por vez para evitar conflito na mesma conta do Instagram.

Para usar o Chrome, instale a extensão descompactada em `deploy/estudio/chrome-extension` pelo menu **Carregar sem compactação** em `chrome://extensions`. Esta extensão se conecta ao transmissor do Webinar Brave na porta local 4180.

No Mac com Node.js 22 e FFmpeg instalados, execute em `deploy/estudio`:

```sh
npm ci --omit=dev
cp .env.chrome.example .env.chrome
chmod 600 .env.chrome
```

Preencha `.env.chrome` com a URL do painel, os dados da chave permanente e um token exclusivo do Chrome. Cadastre o mesmo token como `ESTUDIO_CHROME_WORKER_TOKEN` no servidor do Webinar Brave. O token da VPS continua em `ESTUDIO_WORKER_TOKEN`. Gere pelo menos 32 caracteres aleatórios para cada token.

```sh
caffeinate -i node --env-file=.env.chrome chrome-worker.mjs
```

No painel, clique em **Gerar código de conexão** para abrir o gerador local. Clique em **Gerar código** e copie o código. Abra o Instagram na conta da live, clique na nova extensão e cole o código para conectar essa aba. Você também pode digitar `parear` no terminal para gerar um código. Mantenha o Mac, o transmissor e o Chrome ligados no horário. O Chrome só consulta a fila quando a extensão está conectada. Se a aba mudar ou a sessão expirar, reconecte antes de programar uma live pública.

Para publicar a mudança, aplique a migração `estudio_live_executor` antes do novo deploy da Vercel. Faça um ensaio em Prática com cada opção e confira no painel se cada transmissor executa suas próprias lives. Se estiver usando o Firefox na VPS, configure `ESTUDIO_BROWSER=firefox` e aponte `ESTUDIO_PROFILE_DIR` para o perfil autenticado.
