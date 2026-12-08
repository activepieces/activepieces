import { CHAT_ALLOWED_MIME_TYPES } from '@activepieces/shared';
import { t } from 'i18next';
import { File, FileText, Image, LucideIcon, Table2 } from 'lucide-react';

function kindOf({
  name,
  mediaType,
}: {
  name: string;
  mediaType: string;
}): FileKind {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  const known = mediaType !== '' && mediaType !== 'application/octet-stream';
  if (
    mediaType.startsWith('image/') ||
    (!known && IMAGE_EXTENSIONS.includes(extension))
  ) {
    return { label: t('Image'), icon: Image, isImage: true };
  }
  if (mediaType === 'application/pdf' || (!known && extension === 'pdf')) {
    return { label: 'PDF', icon: FileText, isImage: false };
  }
  if (mediaType === 'text/csv' || (!known && extension === 'csv')) {
    return { label: 'CSV', icon: Table2, isImage: false };
  }
  return { label: t('File'), icon: File, isImage: false };
}

function formatSize({ bytes }: { bytes: number }): string {
  if (bytes < KB) return `${bytes} B`;
  const kilobytes = Math.round(bytes / KB);
  if (kilobytes < KB) return `${kilobytes} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

function canAttach({ file }: { file: File }): boolean {
  return ALLOWED_MEDIA_TYPES.has(file.type);
}

const ALLOWED_MEDIA_TYPES: ReadonlySet<string> = new Set(
  CHAT_ALLOWED_MIME_TYPES,
);
const ACCEPT = CHAT_ALLOWED_MIME_TYPES.join(',');
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
const KB = 1024;
const MB = KB * KB;

type FileKind = { label: string; icon: LucideIcon; isImage: boolean };

export const fileUtils = { kindOf, formatSize, canAttach, ACCEPT };
