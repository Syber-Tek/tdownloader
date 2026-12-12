import test from 'node:test';
import assert from 'node:assert/strict';
import { formatQueueNotification } from '../src/download-summary.js';

test('formats a completed queue summary', () => {
  assert.deepEqual(
    formatQueueNotification({ completed: 2, failed: 1, cancelled: 0, pending: 0 }, false),
    { title: 'Downloads complete', body: '2 files downloaded, 1 failure.' }
  );
});

test('reports stopped queues and files left in the queue', () => {
  assert.deepEqual(
    formatQueueNotification({ completed: 1, failed: 0, cancelled: 1, pending: 2 }, true),
    { title: 'Download queue stopped', body: '1 file downloaded, 1 file cancelled, 2 files remaining.' }
  );
});
