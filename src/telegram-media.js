function hasAttribute(document, className) {
  return (document.attributes || []).some((attribute) => attribute.className === className);
}

export function getTelegramDocumentType(document) {
  const mimeType = String(document.mime_type || '').toLowerCase();
  if (mimeType.startsWith('video/') || hasAttribute(document, 'DocumentAttributeVideo')) {
    return 'video';
  }
  if (mimeType.startsWith('audio/') || hasAttribute(document, 'DocumentAttributeAudio')) {
    return 'audio';
  }
  return 'document';
}

export function getTelegramDocumentFilename(document, fallback) {
  const filenameAttribute = (document.attributes || []).find(
    (attribute) => attribute.className === 'DocumentAttributeFilename'
  );
  return filenameAttribute?.fileName || fallback;
}
