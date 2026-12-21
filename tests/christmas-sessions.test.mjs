import { test } from "node:test";
import assert from "node:assert/strict";
import { nextDailySessions, validTimeZone } from "../src/lib/christmas-sessions.ts";

const timezone = "America/Sao_Paulo";
const times = ["13:00", "16:00", "18:00", "22:00"];
const sessionDates = (now) => nextDailySessions(times, timezone, Date.parse(now))
  .map(({ startMs }) => new Date(startMs).toISOString());

test("returns one upcoming occurrence for each Brasília time", () => {
  assert.deepEqual(sessionDates("2026-12-21T15:59:00Z"), [
    "2026-12-21T16:00:00.000Z",
    "2026-12-21T19:00:00.000Z",
    "2026-12-21T21:00:00.000Z",
    "2026-12-22T01:00:00.000Z",
  ]);
});

test("rolls a session to tomorrow at its exact start without dropping the other choices", () => {
  assert.deepEqual(sessionDates("2026-12-21T16:00:00Z"), [
    "2026-12-21T19:00:00.000Z",
    "2026-12-21T21:00:00.000Z",
    "2026-12-22T01:00:00.000Z",
    "2026-12-22T16:00:00.000Z",
  ]);
});

test("accepts real visitor timezones and rejects unknown IP timezone headers", () => {
  assert.equal(validTimeZone("America/Mexico_City"), "America/Mexico_City");
  assert.equal(validTimeZone("Invalid/Timezone"), undefined);
});
