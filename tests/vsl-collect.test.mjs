import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanParams, countryName, domainAllowed, isBot, normalizeDomain, originHost, parseBatch } from "../src/lib/vsl/collect.ts";
import { formatClock, parseClock, readSettings } from "../src/lib/vsl/settings.ts";

const id = "10000000-0000-4000-8000-000000000001";
const event = { id, type: "viewed", position: 0, age: 0 };
const batch = (over = {}) => JSON.stringify({ player: "a".repeat(24), session: id, device: id, params: {}, events: [event], ...over });

test("lote: aceita válido, limita a idade e recusa o resto", () => {
  const now = Date.parse("2026-09-01T12:00:00Z");
  const ok = parseBatch(batch({ events: [{ ...event, position: 7.9, age: 60_000 }, { ...event, age: 9e9 }] }), now);
  assert.deepEqual(ok.events.map((e) => [e.position, e.at]), [[7, "2026-09-01T11:59:00.000Z"], [0, "2026-09-01T11:55:00.000Z"]]);
  for (const raw of ["", "{", batch({ player: "x" }), batch({ events: [] }), batch({ events: Array(51).fill(event) }),
    batch({ events: [{ ...event, position: -1 }] }), batch({ events: [{ ...event, type: "clicked" }] }),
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
