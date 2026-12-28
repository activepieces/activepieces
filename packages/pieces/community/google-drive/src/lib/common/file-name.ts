import { extension, extensions } from 'mime-types';

function ownExtension(name: string): string | undefined {
  return /\.([a-z0-9]{1,10})$/i.exec(name.trim())?.[1];
}

function fitsType({ own, mimeType }: { own: string; mimeType: string | undefined }): boolean {
  const type = mimeType?.split(';')[0].trim().toLowerCase();
  const known = type && type !== 'application/octet-stream' ? extensions[type] : undefined;
  return known
    ? [...known, ...(ALSO_SAVED_AS[type ?? ''] ?? [])].includes(own.toLowerCase())
    : /[a-z]/i.test(own);
}

function extensionFor({ name, mimeType }: NamedType): string | undefined {
  const own = ownExtension(name);
  if (own && fitsType({ own, mimeType })) {
    return own;
  }
  const typed = mimeType ? extension(mimeType) : false;
  if (!typed) {
    return undefined;
  }
  return USUAL_EXTENSIONS[typed] ?? typed;
}

function withExtension({ name, mimeType }: NamedType): string {
  const wanted = extensionFor({ name, mimeType });
  if (!wanted || name.trim().toLowerCase().endsWith(`.${wanted.toLowerCase()}`)) {
    return name;
  }
  return `${name}.${wanted}`;
}

const ALSO_SAVED_AS: Record<string, string[] | undefined> = {
  'application/vnd.ms-excel': ['csv'],
  'application/json': ['geojson', 'topojson', 'ipynb', 'har'],
  'video/mp4': ['m4v', 'm4a'],
  'image/jpeg': ['jfif'],
  'text/plain': ['csv', 'tsv', 'md', 'json', 'xml', 'yaml', 'yml', 'html', 'css', 'js', 'ts', 'py', 'sql', 'srt', 'vtt', 'ics', 'toml', 'cfg', 'cnf', 'env', 'properties', 'jsonl', 'ndjson', 'geojson', 'sh'],
};

const USUAL_EXTENSIONS: Record<string, string | undefined> = {
  mpga: 'mp3',
  qt: 'mov',
  markdown: 'md',
};

export const fileNaming = {
  extensionFor,
  withExtension,
};

type NamedType = { name: string; mimeType: string | undefined };
