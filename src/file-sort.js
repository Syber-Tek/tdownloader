const STATUS_PRIORITY = {
  downloading: 0,
  paused: 0,
  pending: 1,
  failed: 2,
  cancelled: 3,
  skipped: 4,
  completed: 5,
};

function numberValue(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function compareText(left, right) {
  return String(left ?? '').localeCompare(String(right ?? ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
}

export function sortFiles(files, column, ascending = true) {
  const direction = ascending ? 1 : -1;

  return [...files].sort((left, right) => {
    let comparison = 0;

    switch (column) {
      case 'status':
        comparison =
          (Object.hasOwn(STATUS_PRIORITY, left.status) ? STATUS_PRIORITY[left.status] : Number.MAX_SAFE_INTEGER) -
          (Object.hasOwn(STATUS_PRIORITY, right.status) ? STATUS_PRIORITY[right.status] : Number.MAX_SAFE_INTEGER);
        break;
      case 'size':
        comparison = numberValue(left.file_size) - numberValue(right.file_size);
        break;
      case 'date':
        comparison = compareText(left.message_date, right.message_date);
        break;
      case 'type':
        comparison = compareText(left.file_type, right.file_type);
        break;
      case 'progress':
        comparison = numberValue(left.progress) - numberValue(right.progress);
        break;
      case 'name':
      default:
        comparison = compareText(left.filename, right.filename);
        break;
    }

    if (comparison !== 0) return comparison * direction;
    return compareText(left.filename, right.filename);
  });
}
