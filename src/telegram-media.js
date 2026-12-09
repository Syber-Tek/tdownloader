const VIDEO_EXTENSIONS = new Set([
  '3g2', '3gp', 'asf', 'avi', 'divx', 'dv', 'f4v', 'flv',
  'm1v', 'm2t', 'm2ts', 'm2v', 'm4v', 'mkv', 'mov', 'mp4',
  'mpe', 'mpeg', 'mpg', 'mpv', 'mts', 'mxf', 'ogv', 'qt',
  'rm', 'rmvb', 'roq', 'ts', 'vob', 'webm', 'wmv', 'yuv',
]);

function hasAttribute(document, className) {
  return (document.attributes || []).some((attribute) => attribute.className === className);
}

export function getTelegramDocumentType(document, filename = '') {
  const mimeType = String(document.mime_type || '').toLowerCase();
  const extension = String(filename).trim().match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  if (
    mimeType.startsWith('video/') ||
    hasAttribute(document, 'DocumentAttributeVideo') ||
    VIDEO_EXTENSIONS.has(extension)
  ) {
    return 'video';
  }
  return 'document';
}

export function getTelegramDocumentFilename(document, fallback) {
  const filenameAttribute = (document.attributes || []).find(
    (attribute) => attribute.className === 'DocumentAttributeFilename'
  );
  return filenameAttribute?.fileName || fallback;
}
