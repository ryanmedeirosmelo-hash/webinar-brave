import { randomBytes } from "node:crypto";

const path = "/parear";

export function pairingPage({ address, issueCode, connected, currentCode }) {
  const endpoint = new URL(address);

  return (request, response) => {
    if (request.headers.host !== endpoint.host || request.socket.remoteAddress !== endpoint.hostname) {
      response.writeHead(403).end();
      return;
    }
    if (request.url !== path || !["GET", "POST"].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    let blocked = false;
    if (request.method === "POST") {
      if (request.headers.origin !== endpoint.origin) {
        response.writeHead(403).end();
        return;
      }
      blocked = !issueCode();
      if (!blocked) {
        response.writeHead(303, { Location: path, "Cache-Control": "no-store" }).end();
        return;
      }
    }
    const nonce = randomBytes(18).toString("base64");
    const code = currentCode();
    response.writeHead(blocked ? 409 : 200, {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Conectar extensão do Chrome</title>
  <style nonce="${nonce}">
    :root { color-scheme: dark; font: 16px system-ui; color: #f1f5f9; background: #020617; }
    body { margin: 1.25rem; }
    main { max-width: 32rem; margin: 8vh auto; padding: 1.5rem; border: 1px solid #334155; border-radius: 1rem; background: #0f172a; }
    h1 { font-size: 1.5rem; margin-top: 0; }
    p { color: #cbd5e1; line-height: 1.55; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: .625rem; }
    input, button { box-sizing: border-box; min-height: 44px; padding: .55rem .85rem; border: 1px solid #64748b; border-radius: .5rem; font: inherit; }
    button { cursor: pointer; background: #cbad78; color: #020617; font-weight: 650; }
    input { width: 11rem; background: #020617; font: 700 1.35rem ui-monospace, monospace; letter-spacing: .12em; }
    :focus-visible { outline: 2px solid #f1d197; outline-offset: 3px; }
  </style>
</head>
<body>
<main>
  <h1>Conectar extensão do Chrome</h1>
  <p>Status da extensão: <strong>${connected() ? "Conectada" : "Aguardando conexão"}</strong></p>
  <p>Abra o Instagram no Chrome, clique na extensão <strong>Estúdio de Lives · Webinar Brave</strong> nessa aba e cole o código.</p>
  ${blocked ? '<p role="alert">Aguarde a operação em andamento para gerar outro código.</p>' : ""}
  ${code ? `<p id="validade">O código vale por três minutos.</p>
  <div class="actions">
    <input id="codigo" aria-label="Código de conexão" aria-describedby="validade" value="${code.code}" readonly>
    <button id="copiar" type="button">Copiar código</button>
  </div>
  <p id="feedback" role="status"></p>` : ""}
  <form method="post" action="/parear"><button type="submit">${code ? "Gerar novo código" : "Gerar código"}</button></form>
  ${code ? `<script nonce="${nonce}">
    document.querySelector("#copiar").addEventListener("click", async () => {
      const field = document.querySelector("#codigo");
      const feedback = document.querySelector("#feedback");
      try {
        await navigator.clipboard.writeText(field.value);
        feedback.textContent = "Código copiado.";
      } catch {
        field.focus();
        field.select();
        feedback.textContent = "Código selecionado. Copie com o teclado.";
      }
    });
  </script>` : ""}
</main>
</body>
</html>`);
  };
}
