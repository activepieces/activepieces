import { isNil } from '@activepieces/core-utils';
import {
  AgentAllowedMimeType,
  CHAT_ALLOWED_MIME_TYPES,
} from '@activepieces/shared';
import { t } from 'i18next';
import {
  File as FileIcon,
  FileBraces,
  FileText,
  Image,
  LucideIcon,
  Table2,
} from 'lucide-react';

function mediaTypeOf({
  name,
  type,
}: {
  name: string;
  type: string;
}): AgentAllowedMimeType | null {
  if (isAllowed(type)) return type;
  if (type !== '' && !LOOSE_TYPES.has(type)) return null;
  const extension = name.includes('.')
    ? name.split('.').pop()?.toLowerCase() ?? ''
    : '';
  return BY_EXTENSION.get(extension) ?? null;
}

function refusalOf({ file }: { file: File }): FileRefusal | null {
  if (isNil(mediaTypeOf({ name: file.name, type: file.type }))) return 'type';
  if (Math.ceil(file.size / 3) * 4 > MAX_BASE64_CHARS) return 'size';
  return null;
}

function kindOf({
  name,
  mediaType,
}: {
  name: string;
  mediaType: string;
}): FileKind {
  const type = mediaTypeOf({ name, type: mediaType }) ?? mediaType;
  if (type.startsWith('image/')) {
    return { label: t('Image'), icon: Image, isImage: true };
  }
  switch (type) {
    case 'application/pdf':
      return { label: 'PDF', icon: FileText, isImage: false };
    case 'text/csv':
      return { label: 'CSV', icon: Table2, isImage: false };
    case 'text/plain':
      return { label: t('Text'), icon: FileText, isImage: false };
    case 'text/markdown':
      return { label: 'Markdown', icon: FileText, isImage: false };
    case 'application/json':
      return { label: 'JSON', icon: FileBraces, isImage: false };
    default:
      return { label: t('File'), icon: FileIcon, isImage: false };
  }
}

function formatSize({ bytes }: { bytes: number }): string {
  if (bytes < KB) return `${bytes} B`;
  const kilobytes = Math.round(bytes / KB);
  if (kilobytes < KB) return `${kilobytes} KB`;
  return `${(bytes / MB).toFixed(1)} MB`;
}

function isAllowed(type: string): type is AgentAllowedMimeType {
  return ALLOWED.has(type);
}

const KB = 1024;
const MB = KB * KB;
const MAX_SIZE = 10 * MB;
const MAX_BASE64_CHARS = Math.ceil((MAX_SIZE * 4) / 3);
const MAX_SIZE_LABEL = `${MAX_SIZE / MB} MB`;
const ALLOWED: ReadonlySet<string> = new Set(CHAT_ALLOWED_MIME_TYPES);
const LOOSE_TYPES: ReadonlySet<string> = new Set([
  'application/octet-stream',
  'application/vnd.ms-excel',
  'application/csv',
  'text/x-csv',
  'text/x-markdown',
]);
const BY_EXTENSION: ReadonlyMap<string, AgentAllowedMimeType> = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['pdf', 'application/pdf'],
  ['csv', 'text/csv'],
  ['txt', 'text/plain'],
  ['md', 'text/markdown'],
  ['markdown', 'text/markdown'],
  ['json', 'application/json'],
]);
const ACCEPT = [
  ...CHAT_ALLOWED_MIME_TYPES,
  ...[...BY_EXTENSION.keys()].map((extension) => `.${extension}`),
].join(',');
const TYPES_LABEL = 'PNG, JPG, GIF, WebP, PDF, CSV, TXT, MD, JSON';

type FileRefusal = 'type' | 'size';
type FileKind = { label: string; icon: LucideIcon; isImage: boolean };

export const chatFileUtils = {
  mediaTypeOf,
  refusalOf,
  kindOf,
  formatSize,
  ACCEPT,
  MAX_SIZE_LABEL,
  TYPES_LABEL,
};
export type { FileRefusal };
