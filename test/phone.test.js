import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTelegramPhone } from '../src/phone.js';

test('normalizes a phone number in international format', () => {
  assert.equal(normalizeTelegramPhone(' +1 (202) 555-0123 '), '+12025550123');
});

test('rejects local-only and malformed phone numbers', () => {
  assert.throws(() => normalizeTelegramPhone('0207276991'), /international format/);
  assert.throws(() => normalizeTelegramPhone('+0123456789'), /international format/);
});
