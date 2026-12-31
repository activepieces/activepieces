function assertUploadable({ filePath }: { filePath: string }): void {
  const refused = ['#', '%'].filter((character) => filePath.includes(character));
  if (refused.length > 0) {
    throw new Error(
      `File Path "${filePath}" contains ${refused.join(' and ')}, which Supabase Storage does not accept. Remove it and try again.`
    );
  }
}

function clean({ filePath }: { filePath: string }): string {
  return filePath.replace(/^\/|\/$/g, '').replace(/\/+/g, '/');
}

function toRequestPath({ filePath }: { filePath: string }): string {
  return filePath
    .replace(/%(?![0-9a-f]{2})/gi, '%25')
    .replace(/\?/g, '%3F')
    .replace(/#/g, '%23');
}

function toPublicUrl({ publicUrl }: { publicUrl: string }): string {
  return publicUrl.replace(/\?/g, '%3F');
}

function toSignedUrl({ signedUrl, bucket, filePath }: ToSignedUrlParams): string {
  const pathStart = signedUrl.indexOf(SIGNED_PATH);
  const queryStart = signedUrl.lastIndexOf('?token=');
  if (!/[?#]/.test(filePath) || pathStart === -1 || queryStart === -1) {
    return signedUrl;
  }
  const base = signedUrl.slice(0, pathStart + SIGNED_PATH.length);
  return new URL(`${base}${bucket}/${toRequestPath({ filePath })}${signedUrl.slice(queryStart)}`).href;
}

function contentType({ filename, extension, filePath }: ContentTypeParams): string {
  const candidates = [extensionOf(filename), extension?.replace(/^\./, ''), extensionOf(filePath)];
  const known = candidates
    .map((candidate) => CONTENT_TYPES.get((candidate ?? '').toLowerCase()))
    .find((type) => type !== undefined);
  return known ?? 'application/octet-stream';
}

function extensionOf(name: string | undefined): string | undefined {
  return name?.match(/\.([^./\\]+)$/)?.[1];
}

const SIGNED_PATH = '/object/sign/';

const CONTENT_TYPES = new Map([
  ['7z', 'application/x-7z-compressed'],
  ['aac', 'audio/aac'],
  ['avi', 'video/x-msvideo'],
  ['avif', 'image/avif'],
  ['bmp', 'image/bmp'],
  ['css', 'text/css;charset=UTF-8'],
  ['csv', 'text/csv;charset=UTF-8'],
  ['doc', 'application/msword'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['eml', 'message/rfc822'],
  ['epub', 'application/epub+zip'],
  ['flac', 'audio/flac'],
  ['gif', 'image/gif'],
  ['gz', 'application/gzip'],
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
  ['htm', 'text/html;charset=UTF-8'],
  ['html', 'text/html;charset=UTF-8'],
  ['ico', 'image/x-icon'],
  ['ics', 'text/calendar;charset=UTF-8'],
  ['jpeg', 'image/jpeg'],
  ['jpg', 'image/jpeg'],
  ['js', 'text/javascript;charset=UTF-8'],
  ['json', 'application/json'],
  ['log', 'text/plain;charset=UTF-8'],
  ['m4a', 'audio/mp4'],
  ['m4v', 'video/x-m4v'],
  ['md', 'text/markdown;charset=UTF-8'],
  ['mkv', 'video/x-matroska'],
  ['mov', 'video/quicktime'],
  ['mp3', 'audio/mpeg'],
  ['mp4', 'video/mp4'],
  ['mpeg', 'video/mpeg'],
  ['odp', 'application/vnd.oasis.opendocument.presentation'],
  ['ods', 'application/vnd.oasis.opendocument.spreadsheet'],
  ['odt', 'application/vnd.oasis.opendocument.text'],
  ['ogg', 'audio/ogg'],
  ['otf', 'font/otf'],
  ['pdf', 'application/pdf'],
  ['png', 'image/png'],
  ['ppt', 'application/vnd.ms-powerpoint'],
  ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['rar', 'application/vnd.rar'],
  ['rtf', 'application/rtf'],
  ['svg', 'image/svg+xml'],
  ['tar', 'application/x-tar'],
  ['tif', 'image/tiff'],
  ['tiff', 'image/tiff'],
  ['ttf', 'font/ttf'],
  ['txt', 'text/plain;charset=UTF-8'],
  ['wav', 'audio/wav'],
  ['webm', 'video/webm'],
  ['webp', 'image/webp'],
  ['woff', 'font/woff'],
  ['woff2', 'font/woff2'],
  ['xls', 'application/vnd.ms-excel'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['xml', 'application/xml'],
  ['yaml', 'application/yaml'],
  ['yml', 'application/yaml'],
  ['zip', 'application/zip'],
]);

export const storagePath = { assertUploadable, clean, toRequestPath, toPublicUrl, toSignedUrl, contentType };

type ToSignedUrlParams = { signedUrl: string; bucket: string; filePath: string };

type ContentTypeParams = { filename?: string; extension?: string; filePath: string };
