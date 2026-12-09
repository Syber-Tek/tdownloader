import assert from 'node:assert/strict';
import test from 'node:test';
import { sortFiles } from '../src/file-sort.js';

test('status sorting puts active downloads before pending and completed files', () => {
  const files = [
    { filename: 'done.zip', status: 'completed' },
    { filename: 'next.zip', status: 'pending' },
    { filename: 'active.zip', status: 'downloading' },
  ];

  assert.deepEqual(
    sortFiles(files, 'status').map((file) => file.filename),
    ['active.zip', 'next.zip', 'done.zip']
  );
});

test('size sorting compares raw byte counts in either direction', () => {
  const files = [
    { filename: 'largest.bin', file_size: 2_000_001 },
    { filename: 'smallest.bin', file_size: 1024 },
    { filename: 'middle.bin', file_size: 2_000_000 },
  ];

  assert.deepEqual(
    sortFiles(files, 'size').map((file) => file.filename),
    ['smallest.bin', 'middle.bin', 'largest.bin']
  );
  assert.deepEqual(
    sortFiles(files, 'size', false).map((file) => file.filename),
    ['largest.bin', 'middle.bin', 'smallest.bin']
  );
});

test('name, date, type, and progress columns sort on their own values', () => {
  const files = [
    { filename: 'Beta', message_date: '2024-02-01', file_type: 'video', progress: 10 },
    { filename: 'Alpha', message_date: '2024-03-01', file_type: 'photo', progress: 80 },
  ];

  assert.deepEqual(sortFiles(files, 'name').map((file) => file.filename), ['Alpha', 'Beta']);
  assert.deepEqual(sortFiles(files, 'date', false).map((file) => file.filename), ['Alpha', 'Beta']);
  assert.deepEqual(sortFiles(files, 'type').map((file) => file.filename), ['Alpha', 'Beta']);
  assert.deepEqual(sortFiles(files, 'progress', false).map((file) => file.filename), ['Alpha', 'Beta']);
});
