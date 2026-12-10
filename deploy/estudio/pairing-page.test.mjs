import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright";
import { pairingPage } from "./pairing-page.mjs";

test("Chrome can submit the local pairing form while foreign origins are rejected", async () => {
  let code;
  let handle;
  const server = createServer((request, response) => handle(request, response));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = "http://127.0.0.1:" + server.address().port;
  const url = address + "/parear";
  handle = pairingPage({
    address,
    issueCode: () => { code = { code: "12345678" }; return code; },
    currentCode: () => code,
    connected: () => false,
  });
  let browser;
  try {
    for (const origin of ["null", "https://webinar.example"]) {
      const response = await fetch(url, { method: "POST", headers: { Origin: origin } });
      assert.equal(response.status, 403);
    }
    assert.equal(code, undefined);

    browser = await chromium.launch(process.env.ESTUDIO_TEST_BROWSER_CHANNEL
      ? { channel: process.env.ESTUDIO_TEST_BROWSER_CHANNEL } : {});
    const page = await browser.newPage();
    await page.goto(url);
    const submitted = page.waitForResponse((response) => response.url() === url && response.request().method() === "POST");
    await page.getByRole("button", { name: "Gerar código", exact: true }).click();
    const response = await submitted;
    assert.equal(response.status(), 303);
    assert.equal((await response.request().allHeaders()).origin, address);
    assert.equal(await page.getByRole("textbox", { name: "Código de conexão" }).inputValue(), "12345678");
  } finally {
    await browser?.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
