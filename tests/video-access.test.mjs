import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScheduledStartAt, isSessionStart, nextSessionStart } from '../src/lib/time.ts';
import {
  isWithinWindow,
  previewVideoWindow,
  sessionVideoWindow,
  PREVIEW_MIN_SECONDS,
  RESUME_WINDOW_SECONDS,
  VIDEO_GRACE_SECONDS,
  VIDEO_LEAD_SECONDS,
} from '../src/lib/video-window.ts';
import { isBunnyCdnHost, signBunnyUrl } from '../src/lib/bunny-token.ts';
import { newPreviewCode, previewCodeMatches } from '../src/lib/preview-code.ts';
import { configuredBunnyHosts } from '../src/lib/video-source.ts';

const TZ = 'America/Sao_Paulo';
const at = (date, time) => buildScheduledStartAt(date, time, TZ).getTime();

// 2026-12-01 é uma terça-feira (ISO 2).
const weekly = {
  type: 'unico',
  timezone: TZ,
  start_at: '2026-12-01T23:00:00.000Z', // 20:00 em São Paulo
  available_times: ['20:00'],
  jit_interval_minutes: 15,
  duration_seconds: 3600,
  recurrence_enabled: true,
  recurrence_freq: 'weekly',
  recurrence_days: [2],
};

const jit = {
  type: 'just_in_time',
  timezone: TZ,
  start_at: null,
  available_times: [],
  jit_interval_minutes: 25, // não divide 24h: o primeiro horário do dia "vira" a meia-noite
  duration_seconds: 1800,
  recurrence_enabled: false,
  recurrence_freq: 'none',
  recurrence_days: [],
};

test('isSessionStart accepts only real session starts of a weekly webinar', () => {
  assert.equal(isSessionStart(weekly, at('2026-12-08', '20:00')), true, 'next Tuesday');
  assert.equal(isSessionStart(weekly, at('2026-12-09', '20:00')), false, 'Wednesday is not a class day');
  assert.equal(isSessionStart(weekly, at('2026-12-08', '20:01')), false, 'not a configured time');
  assert.equal(isSessionStart(weekly, at('2026-12-08', '20:00') + 30_000), false, 'not on the minute');
  assert.equal(isSessionStart(weekly, Number.NaN), false);
});

test('isSessionStart accepts every start the app itself schedules', () => {
  for (const webinar of [weekly, jit]) {
    const from = at('2026-12-07', '00:00');
    for (let now = from; now < from + 9 * 86_400_000; now += 7 * 60_000) {
      const start = nextSessionStart(webinar, now).getTime();
      assert.equal(isSessionStart(webinar, start), true, `${webinar.type} start ${new Date(start).toISOString()}`);
    }
  }
});

test('isSessionStart rejects made-up just-in-time slots', () => {
  assert.equal(isSessionStart(jit, at('2026-12-10', '10:25')), true);
  assert.equal(isSessionStart(jit, at('2026-12-10', '10:26')), false);
  assert.equal(isSessionStart(jit, at('2026-12-10', '00:07')), false);
});

test('session window opens just before the start and closes after the grace period', () => {
  const start = Date.UTC(2026, 11, 8, 23);
  const live = sessionVideoWindow(start, 3600, false);
  assert.equal(live.opensAtMs, start - VIDEO_LEAD_SECONDS * 1000);
  assert.equal(live.closesAtMs, start + (3600 + VIDEO_GRACE_SECONDS) * 1000);
  assert.equal(isWithinWindow(live, live.opensAtMs - 1), false);
  assert.equal(isWithinWindow(live, live.opensAtMs), true);
  assert.equal(isWithinWindow(live, live.closesAtMs - 1), true);
  assert.equal(isWithinWindow(live, live.closesAtMs), false, 'link must not be handed out after the session');

  const resume = sessionVideoWindow(start, 3600, true);
  assert.equal(resume.closesAtMs, start + RESUME_WINDOW_SECONDS * 1000);
  const longResume = sessionVideoWindow(start, 30 * 3600, true);
  assert.equal(longResume.closesAtMs, start + (30 * 3600 + VIDEO_GRACE_SECONDS) * 1000);
});

test('preview window covers the whole class with a two-hour minimum', () => {
  const now = Date.UTC(2026, 11, 10, 12);
  assert.deepEqual(previewVideoWindow(1800, now), { opensAtMs: now, closesAtMs: now + PREVIEW_MIN_SECONDS * 1000 });
  assert.equal(previewVideoWindow(3 * 3600, now).closesAtMs, now + (3 * 3600 + VIDEO_GRACE_SECONDS) * 1000);
});

test('bunny directory token follows the documented formula and stays in the path', () => {
  const key = 'chave-de-teste';
  const expires = 1_800_000_000;
  const signed = signBunnyUrl('https://vz-abc.b-cdn.net/0f3c-guid/playlist.m3u8', key, expires);

  const expected = createHash('sha256')
    .update(`${key}/0f3c-guid/${expires}token_path=/0f3c-guid/`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
  assert.equal(
    signed,
    `https://vz-abc.b-cdn.net/bcdn_token=${expected}&token_path=%2F0f3c-guid%2F&expires=${expires}/0f3c-guid/playlist.m3u8`
  );
  assert.doesNotMatch(signed, /chave-de-teste/, 'the key never goes in the URL');
  assert.equal(signBunnyUrl('https://vz-abc.b-cdn.net/0f3c-guid/playlist.m3u8', key, expires), signed);
  assert.notEqual(signBunnyUrl('https://vz-abc.b-cdn.net/0f3c-guid/playlist.m3u8', 'outra', expires), signed);
  assert.notEqual(signBunnyUrl('https://vz-abc.b-cdn.net/0f3c-guid/playlist.m3u8', key, expires + 1), signed);
});

test('bunny file at the zone root is signed alone, never the whole zone', () => {
  const signed = new URL(signBunnyUrl('https://vz-abc.b-cdn.net/aula.mp4', 'k', 1_800_000_000));
  assert.equal(signed.pathname, '/aula.mp4');
  assert.ok(signed.searchParams.get('token'));
  assert.equal(signed.searchParams.get('token_path'), null);
  assert.equal(signed.searchParams.get('expires'), '1800000000');
});

test('only Bunny CDN hosts get signed', () => {
  assert.equal(isBunnyCdnHost('vz-abc.b-cdn.net'), true);
  assert.equal(isBunnyCdnHost('VZ-ABC.B-CDN.NET'), true);
  assert.equal(isBunnyCdnHost('b-cdn.net.evil.example'), false);
  assert.equal(isBunnyCdnHost('evil-b-cdn.net'), false);
  assert.equal(isBunnyCdnHost('video.exemplo.com', ['video.exemplo.com']), true);
});

test('configured Bunny hostnames accept the multi-library format', () => {
  const previous = process.env.BUNNY_CDN_HOSTNAME;
  try {
    process.env.BUNNY_CDN_HOSTNAME = '738159=vz-abc.b-cdn.net, 912345=https://Video.Exemplo.com/';
    assert.deepEqual(configuredBunnyHosts(), ['vz-abc.b-cdn.net', 'video.exemplo.com']);
    process.env.BUNNY_CDN_HOSTNAME = 'vz-solo.b-cdn.net';
    assert.deepEqual(configuredBunnyHosts(), ['vz-solo.b-cdn.net']);
    delete process.env.BUNNY_CDN_HOSTNAME;
    assert.deepEqual(configuredBunnyHosts(), []);
  } finally {
    if (previous === undefined) delete process.env.BUNNY_CDN_HOSTNAME;
    else process.env.BUNNY_CDN_HOSTNAME = previous;
  }
});

test('preview codes are long, random and compared strictly', () => {
  const code = newPreviewCode();
  assert.match(code, /^[0-9a-f]{32}$/);
  assert.notEqual(newPreviewCode(), code);

  assert.equal(previewCodeMatches(code, code), true);
  assert.equal(previewCodeMatches(code, code.toUpperCase()), false);
  assert.equal(previewCodeMatches(code, code.slice(0, -1)), false);
  assert.equal(previewCodeMatches(code, `${code}0`), false);
  assert.equal(previewCodeMatches(code, ''), false);
  assert.equal(previewCodeMatches(code, null), false);
  assert.equal(previewCodeMatches(null, code), false);
  assert.equal(previewCodeMatches('', ''), false);
  assert.equal(previewCodeMatches('1', '1'), false, 'the old ?preview=1 never opens a preview');
  assert.equal(previewCodeMatches('curto', 'curto'), false);
});

// ---------- guardas de regressão: a URL do vídeo não volta para o HTML ----------

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test('only server code resolves the raw video URL', () => {
  const allowed = new Set([
    'lib/video-source.ts',
    'lib/video-playback.ts',
    'app/actions/video.ts',
    'app/admin/(panel)/webinars/[id]/video/page.tsx',
  ]);
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8');
    if (/resolveVideoSource|resolveVideoUrl|playbackUrl\w*\(/.test(text)) {
      assert.ok(allowed.has(relative(SRC, file)), `${relative(SRC, file)} must not resolve the video URL`);
    }
  }
  assert.match(readFileSync(join(SRC, 'lib/video-playback.ts'), 'utf8'), /^import "server-only";/m);
});

test('the player never takes a video URL prop and the public webinar drops the preview code', () => {
  const player = readFileSync(join(SRC, 'components/LivePlayer.tsx'), 'utf8');
  assert.doesNotMatch(player, /^\s*videoUrl\??:\s*string/m);
  const publicWebinar = readFileSync(join(SRC, 'lib/public-webinar.ts'), 'utf8');
  assert.match(publicWebinar, /const \{ integrations, internal_name, preview_code, \.\.\.publicFields \} = webinar;/);
  const types = readFileSync(join(SRC, 'types/db.ts'), 'utf8');
  assert.match(types, /PublicWebinar = Omit<Webinar, "integrations" \| "internal_name" \| "preview_code">/);
});
