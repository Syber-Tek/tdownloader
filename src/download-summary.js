function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatQueueNotification(summary, wasStopped) {
  const { completed, failed, cancelled, pending } = summary;
  const title = wasStopped ? 'Download queue stopped' : 'Downloads complete';
  const parts = [];

  if (completed) parts.push(`${countLabel(completed, 'file', 'files')} downloaded`);
  if (failed) parts.push(countLabel(failed, 'failure', 'failures'));
  if (cancelled) parts.push(`${countLabel(cancelled, 'file', 'files')} cancelled`);
  if (pending) parts.push(`${countLabel(pending, 'file', 'files')} remaining`);
  if (parts.length === 0) parts.push('No files were downloaded');

  return { title, body: `${parts.join(', ')}.` };
}
