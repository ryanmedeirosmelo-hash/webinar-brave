import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackingConfig, hasTracking } from '../src/lib/tracking.ts';
import { leadEventId } from '../src/lib/lead-event.ts';

const on = (value) => ({ enabled: true, value });

test('reads only enabled, well-formed tracking ids', () => {
  const config = trackingConfig({
    facebook_pixel: on(' 1234567890123456 '),
    tiktok_pixel: on('C4ABCDEF1234567890'),
    gtm: on('gtm-ab12cd'),
    custom_script: on('<script>console.log(1)</script>'),
    active_campaign: on('SECRET-TOKEN'),
  });
  assert.deepEqual(config, {
    facebookPixelId: '1234567890123456',
    tiktokPixelId: 'C4ABCDEF1234567890',
    gtmId: 'GTM-AB12CD',
    customScript: '<script>console.log(1)</script>',
  });
  assert.equal(hasTracking(config), true);
});

test('drops disabled integrations and values that could break out of the inline script', () => {
  const config = trackingConfig({
    facebook_pixel: on("123');alert(1);//"),
    tiktok_pixel: { enabled: false, value: 'C4ABCDEF1234567890' },
    gtm: on('GTM-ABC"};alert(1)'),
    custom_script: { enabled: false, value: '<script></script>' },
  });
  assert.deepEqual(config, { facebookPixelId: null, tiktokPixelId: null, gtmId: null, customScript: null });
  assert.equal(hasTracking(config), false);
  assert.equal(hasTracking(trackingConfig(null)), false);
});

test('lead event id is stable per registration and does not expose the access token', () => {
  const token = '6f1c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f';
  assert.equal(leadEventId(token), leadEventId(token));
  assert.notEqual(leadEventId(token), leadEventId('another-token'));
  assert.match(leadEventId(token), /^lead_[0-9a-f]{32}$/);
  assert.ok(!leadEventId(token).includes(token.slice(0, 8)));
});

import { trackingConfigFor } from '../src/lib/tracking.ts';

test('legacy GTM stays on /webinar-es until one is configured in the panel', () => {
  assert.equal(trackingConfigFor({ slug: 'webinar-es', integrations: {} }).gtmId, 'GTM-KBSNDJDD');
  assert.equal(
    trackingConfigFor({ slug: 'webinar-es', integrations: { gtm: { enabled: true, value: 'GTM-NEW123' } } }).gtmId,
    'GTM-NEW123'
  );
  assert.equal(trackingConfigFor({ slug: 'outro', integrations: {} }).gtmId, null);
});
