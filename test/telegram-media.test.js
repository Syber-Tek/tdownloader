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

test('detects common video formats from filenames even with generic MIME types', () => {
  const document = { mime_type: 'application/octet-stream', attributes: [] };

  assert.equal(getTelegramDocumentType(document, 'movie.mkv'), 'video');
  assert.equal(getTelegramDocumentType(document, 'movie.MP4'), 'video');
  assert.equal(getTelegramDocumentType(document, 'movie.webm'), 'video');
});

test('includes audio under documents and preserves Telegram document filenames', () => {
  const audio = {
    mime_type: 'application/octet-stream',
    attributes: [{ className: 'DocumentAttributeAudio' }],
  };
  const document = {
    attributes: [{ className: 'DocumentAttributeFilename', fileName: 'report.pdf' }],
  };

  assert.equal(getTelegramDocumentType(audio), 'document');
  assert.equal(getTelegramDocumentFilename(document, 'file_1'), 'report.pdf');
  assert.equal(getTelegramDocumentFilename({ attributes: [] }, 'file_1'), 'file_1');
});
