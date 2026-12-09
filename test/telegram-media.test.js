import assert from 'node:assert/strict';
import test from 'node:test';
import { getTelegramDocumentFilename, getTelegramDocumentType } from '../src/telegram-media.js';

test('detects video documents from GramJS attribute className', () => {
  const document = {
    mime_type: 'application/octet-stream',
    attributes: [{ className: 'DocumentAttributeVideo' }],
  };

  assert.equal(getTelegramDocumentType(document), 'video');
});

test('filters audio attributes and preserves Telegram document filenames', () => {
  const audio = {
    mime_type: 'application/octet-stream',
    attributes: [{ className: 'DocumentAttributeAudio' }],
  };
  const document = {
    attributes: [{ className: 'DocumentAttributeFilename', fileName: 'report.pdf' }],
  };

  assert.equal(getTelegramDocumentType(audio), 'audio');
  assert.equal(getTelegramDocumentFilename(document, 'file_1'), 'report.pdf');
  assert.equal(getTelegramDocumentFilename({ attributes: [] }, 'file_1'), 'file_1');
});
