# Estúdio de Lives

O painel administrativo do Webinar Brave agenda transmissões. O Supabase guarda o vídeo e a fila. Um container na VPS usa o Live Producer do Instagram e envia o vídeo por RTMPS.

A primeira validação usa duas lives em Prática no ambiente de teste. O perfil do navegador fica em um volume da VPS para reaproveitar a sessão do Instagram.

## Ambiente de teste

1. Aplique a migração `20261209180000_estudio_de_lives.sql` no Supabase de teste. Ela cria a tabela `estudio_live_jobs` e o bucket privado `estudio-lives`. Confira se o limite de upload do projeto comporta os vídeos.
2. No ambiente **Preview** do Vercel, configure `NEXT_PUBLIC_SUPABASE_URL`, a chave pública e `SUPABASE_SERVICE_ROLE_KEY` do Supabase de teste. Ajuste `ESTUDIO_LIVES_ENABLED=true` e `ESTUDIO_WORKER_TOKEN` com um token aleatório de pelo menos 32 caracteres. Deixe `ESTUDIO_ALLOW_PUBLIC=false` até validar as transmissões.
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
