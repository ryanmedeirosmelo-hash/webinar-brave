import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanParams, countryName, domainAllowed, isBot, normalizeDomain, originHost, parseBatch } from "../src/lib/vsl/collect.ts";
import { checkoutUrl, conversionKey, paramTaken } from "../src/vsl-player/checkout.ts";
import { buttonSchema, conversionParam, formatClock, parseClock, readSettings } from "../src/lib/vsl/settings.ts";

const id = "10000000-0000-4000-8000-000000000001";
const event = { id, type: "viewed", position: 0, age: 0 };
const batch = (over = {}) => JSON.stringify({ player: "a".repeat(24), session: id, device: id, params: {}, events: [event], ...over });

test("lote: aceita válido, limita a idade e recusa o resto", () => {
  const now = Date.parse("2026-09-01T12:00:00Z");
  const ok = parseBatch(batch({ events: [{ ...event, position: 7.9, age: 60_000 }, { ...event, age: 9e9 }] }), now);
  assert.deepEqual(ok.events.map((e) => [e.position, e.at]), [[7, "2026-09-01T11:59:00.000Z"], [0, "2026-09-01T11:55:00.000Z"]]);
  for (const raw of ["", "{", batch({ player: "x" }), batch({ events: [] }), batch({ events: Array(51).fill(event) }),
    batch({ events: [{ ...event, position: -1 }] }), batch({ events: [{ ...event, type: "bought" }] }),
    batch({ session: "1" }), batch({ params: { a: "x".repeat(40_000) } })]) assert.equal(parseBatch(raw), null);
});

test("dados pessoais saem; dados de campanha ficam", () => {
  assert.deepEqual(cleanParams({
    utm_source: "fb", ad_name: "Anúncio 1", campaign_name: "BF", Email: "x", name: "Ana", cpf: "1", outro: "ana@site.com", vazio: " ", nulo: "a\0b",
  }), { utm_source: "fb", ad_name: "Anúncio 1", campaign_name: "BF", nulo: "ab" });
  assert.equal(Object.keys(cleanParams(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, "v"])))).length, 30);
});

test("domínios", () => {
  assert.equal(originHost("https://www.Site.com:8080"), "site.com");
  for (const bad of ["null", null, "file:///x"]) assert.equal(originHost(bad), null);
  assert.equal(domainAllowed("site.com", ["site.com"]), true);
  assert.equal(domainAllowed("pag.site.com", ["site.com"]), false);
  assert.equal(domainAllowed("pag.site.com", ["*.site.com"]), true);
  assert.equal(domainAllowed("malsite.com", ["*.site.com"]), false);
  assert.equal(domainAllowed("site.com", []), false);
  assert.equal(normalizeDomain("https://www.Site.com.br/pagina?x=1"), "site.com.br");
  assert.equal(normalizeDomain("*.site.com"), "*.site.com");
  for (const bad of ["", "*", "*.com", "site", "a b.com"]) assert.equal(normalizeDomain(bad), null);
});

test("robôs, país, tempo e configuração", () => {
  assert.equal(isBot("facebookexternalhit/1.1"), true);
  assert.equal(isBot(null), true);
  // Navegadores embutidos do Instagram e Facebook são gente.
  assert.equal(isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0 FBAN/FBIOS"), false);
  assert.equal(countryName("BR"), "Brazil");
  assert.equal(countryName("ZZ1"), null);
  assert.deepEqual([parseClock("12:30"), parseClock("1:02:30"), parseClock(""), parseClock("12"), parseClock("1:75")], [750, 3750, 0, null, null]);
  assert.deepEqual([formatClock(750), formatClock(3750), formatClock(5)], ["12:30", "1:02:30", "0:05"]);
  assert.equal(readSettings({ color: "red" }).color, "#7C3AED");
  assert.equal(readSettings({ controls: { play: false } }).controls.volume, true);
});

test("checkout: acrescenta código e UTMs sem mexer no link original", () => {
  const key = conversionKey("a".repeat(24), id, 62.9);
  assert.equal(key, `vsl_${"a".repeat(24)}_10000000000040008000000000000001_62`);
  const url = "https://pay.hotmart.com/X1?off=t4ty&offDiscount=A%20B&sck=webinar-natal";
  const page = "?utm_source=meta&utm_campaign=Black Friday&email=a@b.com&fbclid=1";
  const out = checkoutUrl(url, "xcod", key, page);
  assert.equal(out, `${url}&utm_source=meta&utm_campaign=Black%20Friday&xcod=${key}`);
  // Segundo clique: troca só o nosso código.
  const later = conversionKey("a".repeat(24), id, 90);
  assert.equal(checkoutUrl(out, "xcod", later, page), out.replace(key, later));
  // Parâmetro ocupado fica como está; UTM do link vence a da página; âncora vai no fim.
  assert.equal(checkoutUrl(`${url}#a`, "sck", key, "?utm_source=x"), `${url}&utm_source=x#a`);
  assert.equal(checkoutUrl("https://x.com/p?utm_source=y#a", "src", key, page), `https://x.com/p?utm_source=y&utm_campaign=Black%20Friday&src=${key}#a`);
  assert.equal(checkoutUrl("https://x.com/p?src=", "src", key, ""), `https://x.com/p?src=${key}`);
  assert.deepEqual([paramTaken(url, "sck"), paramTaken(url, "xcod"), paramTaken(out, "xcod")], [true, false, false]);
});

test("botões: link seguro e parâmetro com padrão", () => {
  const ok = { text: "Comprar", url: "https://pay.hotmart.com/X" };
  assert.equal(buttonSchema.parse(ok).at, "pitch");
  for (const url of ["javascript:alert(1)", "data:text/html,x", "pay.hotmart.com/X", ""]) assert.equal(buttonSchema.safeParse({ ...ok, url }).success, false, url);
  assert.deepEqual([undefined, "src", "errado"].map(conversionParam), ["xcod", "src", "xcod"]);
  assert.deepEqual(readSettings({}).buttons, []);
});
