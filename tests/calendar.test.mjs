import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIcs, googleCalendarUrl } from '../src/lib/calendar.ts';
import { whatsappGroupUrl } from '../src/lib/whatsapp.ts';

const event = {
  uid: 'reg-1@autowebinar',
  title: 'Aula: IA, vendas; e você',
  startIso: '2026-12-01T23:00:00.000Z',
  durationSeconds: 3600,
  url: 'https://aula.exemplo.com/watch/abc',
  description: 'Aula ao vivo com Ana.\nEntre pelo link:',
};

test('ics has the session times, an alarm and escaped text', () => {
  const ics = buildIcs(event, Date.UTC(2026, 10, 29, 12));
  assert.match(ics, /DTSTART:20261201T230000Z\r\n/);
  assert.match(ics, /DTEND:20261202T000000Z\r\n/);
  assert.match(ics, /TRIGGER:-PT15M\r\n/);
  assert.ok(ics.includes('SUMMARY:Aula: IA\\, vendas\\; e você\r\n'));
  assert.ok(ics.includes('Ana.\\nEntre'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  for (const line of ics.split('\r\n')) {
    assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line}`);
  }
});

test('google calendar link carries title and utc range', () => {
  const url = new URL(googleCalendarUrl(event));
  assert.equal(url.hostname, 'calendar.google.com');
  assert.equal(url.searchParams.get('dates'), '20261201T230000Z/20261202T000000Z');
  assert.equal(url.searchParams.get('text'), event.title);
  assert.equal(url.searchParams.get('location'), event.url);
});

test('whatsapp group link only accepts enabled https WhatsApp invites', () => {
  const on = (value) => ({ whatsapp_group: { enabled: true, value } });
  assert.equal(whatsappGroupUrl(on('https://chat.whatsapp.com/AbC123')), 'https://chat.whatsapp.com/AbC123');
  assert.equal(whatsappGroupUrl(on('http://chat.whatsapp.com/AbC123')), null);
  assert.equal(whatsappGroupUrl(on('https://chat.whatsapp.com.evil.io/x')), null);
  assert.equal(whatsappGroupUrl(on('javascript:alert(1)')), null);
  assert.equal(whatsappGroupUrl({ whatsapp_group: { enabled: false, value: 'https://chat.whatsapp.com/x' } }), null);
  assert.equal(whatsappGroupUrl(null), null);
});
