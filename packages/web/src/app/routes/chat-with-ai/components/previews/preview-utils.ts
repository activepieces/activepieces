import { parse, unparse } from 'papaparse';

function getNodeText(node: HastNode | undefined): string {
  if (!node) return '';
  if (node.type === 'text') return node.value ?? '';
  return (node.children ?? []).map(getNodeText).join('');
}

function collectRows(node: HastNode | undefined, rows: HastNode[][]): void {
  if (!node?.children) return;
  for (const child of node.children) {
    if (child.type === 'element' && child.tagName === 'tr') {
      const cells = (child.children ?? []).filter(
        (c) =>
          c.type === 'element' && (c.tagName === 'td' || c.tagName === 'th'),
      );
      rows.push(cells);
    } else {
      collectRows(child, rows);
    }
  }
}

function detectPreviewKind(language: string, code: string): PreviewKind {
  const lang = language.trim().toLowerCase();
  const trimmed = code.trimStart();

  if (lang === 'html' || lang === 'htm' || lang === 'xhtml') return 'html';
  if (
    lang === 'svg' ||
    ((lang === 'xml' || lang === 'markup') && trimmed.startsWith('<svg'))
  ) {
    return 'svg';
  }
  if (lang === 'csv') return 'csv';
  if (lang === 'email' || lang === 'eml') return 'email';
  if (lang === 'json' || lang === 'json5') return 'json';
  if (lang === 'md' || lang === 'markdown' || lang === 'mdx') return 'markdown';
  if (lang === 'mermaid') return 'mermaid';
  return 'code';
}

function extractTableFromNode(node: HastNode | undefined): TableData | null {
  const rawRows: HastNode[][] = [];
  collectRows(node, rawRows);
  if (rawRows.length === 0) return null;

  const matrix = rawRows.map((cells) =>
    cells.map((cell) => getNodeText(cell).trim()),
  );
  const columnCount = Math.max(...matrix.map((row) => row.length));
  if (columnCount === 0) return null;

  const normalize = (row: string[]): string[] =>
    Array.from({ length: columnCount }, (_, i) => row[i] ?? '');

  const [first, ...rest] = matrix;
  return { headers: normalize(first), rows: rest.map(normalize) };
}

function parseCsv(code: string): TableData | null {
  const result = parse<string[]>(code.trim(), { skipEmptyLines: true });
  const data = result.data.filter((row) => Array.isArray(row));
  if (data.length === 0) return null;

  const columnCount = Math.max(...data.map((row) => row.length));
  if (columnCount === 0) return null;

  const normalize = (row: string[]): string[] =>
    Array.from({ length: columnCount }, (_, i) => (row[i] ?? '').trim());

  const [first, ...rest] = data;
  return { headers: normalize(first), rows: rest.map(normalize) };
}

function buildCsv(table: TableData): string {
  return unparse([table.headers, ...table.rows]);
}

function buildTsv(table: TableData): string {
  return [table.headers, ...table.rows].map((row) => row.join('\t')).join('\n');
}

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  python: 'py',
  py: 'py',
  json: 'json',
  yaml: 'yaml',
  yml: 'yml',
  bash: 'sh',
  shell: 'sh',
  sh: 'sh',
  sql: 'sql',
  java: 'java',
  kotlin: 'kt',
  go: 'go',
  rust: 'rs',
  rs: 'rs',
  ruby: 'rb',
  php: 'php',
  css: 'css',
  scss: 'scss',
  html: 'html',
  xml: 'xml',
  markdown: 'md',
  md: 'md',
  text: 'txt',
  plaintext: 'txt',
};

function languageToExtension(language: string): string {
  const lang = language.trim().toLowerCase();
  if (LANGUAGE_EXTENSIONS[lang]) return LANGUAGE_EXTENSIONS[lang];
  return /^[a-z0-9]{1,8}$/.test(lang) ? lang : 'txt';
}

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: 'TypeScript',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  javascript: 'JavaScript',
  js: 'JavaScript',
  jsx: 'JavaScript',
  python: 'Python',
  py: 'Python',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  bash: 'Shell',
  shell: 'Shell',
  sh: 'Shell',
  sql: 'SQL',
  java: 'Java',
  kotlin: 'Kotlin',
  go: 'Go',
  rust: 'Rust',
  rs: 'Rust',
  ruby: 'Ruby',
  php: 'PHP',
  css: 'CSS',
  scss: 'SCSS',
  html: 'HTML',
  xml: 'XML',
};

function languageLabel(language: string): string | null {
  const lang = language.trim().toLowerCase();
  if (LANGUAGE_LABELS[lang]) return LANGUAGE_LABELS[lang];
  if (!lang || lang === 'plaintext' || lang === 'text') return null;
  return lang;
}

function countLines(code: string): number {
  const trimmed = code.replace(/\n+$/, '');
  return trimmed === '' ? 0 : trimmed.split('\n').length;
}

const NUMBER_CELL = /^[-+]?[$€£¥]?\s?\d[\d,]*(\.\d+)?\s?(%|[kKmMbB])?$/;

function numericColumns(table: TableData): boolean[] {
  return table.headers.map((_, col) => {
    const cells = table.rows
      .map((row) => row[col]?.trim() ?? '')
      .filter((cell) => cell !== '');
    return cells.length > 0 && cells.every((cell) => NUMBER_CELL.test(cell));
  });
}

function jsonSize(value: unknown): { count: number; kind: 'fields' | 'items' } {
  if (Array.isArray(value)) return { count: value.length, kind: 'items' };
  if (value !== null && typeof value === 'object') {
    return { count: Object.keys(value).length, kind: 'fields' };
  }
  return { count: 1, kind: 'items' };
}

function isFlatRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every(
    (field) => field === null || typeof field !== 'object',
  );
}

function jsonToTable(value: unknown): TableData | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (!value.every(isFlatRecord)) return null;
  const headers = [...new Set(value.flatMap((record) => Object.keys(record)))];
  const rows = value.map((record) =>
    headers.map((key) => {
      const field = Object.prototype.hasOwnProperty.call(record, key)
        ? record[key]
        : undefined;
      return field === null || field === undefined ? '' : String(field);
    }),
  );
  return { headers, rows };
}

const SHORT_SNIPPET_MAX_LINES = 3;

function isShortSnippet(code: string): boolean {
  return countLines(code) <= SHORT_SNIPPET_MAX_LINES;
}

function splitDocument(markdown: string): {
  title: string | null;
  body: string;
  sections: number;
} {
  const match = markdown.trimStart().match(/^#\s+(.+?)\s*#*\s*(?:\n|$)/);
  const title = match
    ? match[1]
        .replace(/[*`]/g, '')
        .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, '')
        .trim()
    : null;
  const body = match
    ? markdown.trimStart().slice(match[0].length).trimStart()
    : markdown;
  const sections = (body.match(/^##\s+\S/gm) ?? []).length;
  return { title: title || null, body, sections };
}

function parseEmail(content: string): EmailParts {
  const lines = content.split('\n');
  const headers: Record<string, string> = {};
  let bodyStart = 0;
  for (let i = 0; i < lines.length && i < 8; i++) {
    const match = lines[i].match(
      /^\s*(?:\*\*)?\s*(subject|to|from|cc|bcc|date|reply-to)\s*(?:\*\*)?\s*:\s*(?:\*\*)?\s*(.*?)\s*$/i,
    );
    if (!match) {
      if (lines[i].trim() === '' && Object.keys(headers).length === 0) {
        continue;
      }
      break;
    }
    headers[match[1].toLowerCase()] = match[2].replace(/\*\*/g, '').trim();
    bodyStart = i + 1;
  }
  return {
    subject: headers['subject'] || null,
    to: headers['to'] || null,
    body: lines.slice(bodyStart).join('\n').trim(),
  };
}

function htmlTitle(html: string): string | null {
  const match =
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ??
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (!match) return null;
  const text = (
    new DOMParser().parseFromString(match[1], 'text/html').body.textContent ??
    ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  return text || null;
}

function isRenderableSvg(svg: string): boolean {
  if (!/<\/svg\s*>/i.test(svg)) return false;
  const doc = new DOMParser().parseFromString(svg, 'text/html');
  return doc.body.querySelector('svg') !== null;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / Math.pow(1024, exponent);
  return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${
    units[exponent]
  }`;
}

/* The card hugs the image: as wide as the image shown at most 480 tall,
   never past 480 wide, never under 320 so the header fits. */
function imageCardWidth(natural: ImageSize | null): number {
  if (!natural || natural.width === 0 || natural.height === 0) {
    return MAX_CARD_WIDTH;
  }
  const shownWidth = Math.min(
    natural.width,
    (natural.width * MAX_IMAGE_HEIGHT) / natural.height,
  );
  return Math.round(
    Math.min(
      MAX_CARD_WIDTH,
      Math.max(MIN_CARD_WIDTH, shownWidth + CARD_CHROME),
    ),
  );
}

const MAX_CARD_WIDTH = 480;
const MIN_CARD_WIDTH = 320;
const MAX_IMAGE_HEIGHT = 480;
const CARD_CHROME = 34;

function parseJsonSafe(
  code: string,
): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(code) };
  } catch {
    return { ok: false };
  }
}

function fileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? (parts.pop() ?? '').toLowerCase() : '';
}

function detectFileKind(mediaType: string, fileName: string): FileKind {
  const mt = mediaType.toLowerCase();
  const ext = fileExtension(fileName);

  if (mt.startsWith('image/')) return 'image';
  if (mt.includes('html') || ext === 'html' || ext === 'htm') return 'html';
  if (
    mt.includes('csv') ||
    mt.includes('tab-separated') ||
    ext === 'csv' ||
    ext === 'tsv'
  ) {
    return 'csv';
  }
  if (mt.includes('json') || ext === 'json') return 'json';
  if (
    mt.includes('markdown') ||
    ext === 'md' ||
    ext === 'markdown' ||
    ext === 'mdx'
  ) {
    return 'markdown';
  }
  if (CODE_EXTENSIONS.has(ext)) return 'code';
  if (mt === 'text/plain' || ext === 'txt') return 'text';
  return 'binary';
}

const CODE_EXTENSIONS = new Set([
  'py',
  'ts',
  'tsx',
  'js',
  'jsx',
  'sql',
  'sh',
  'yaml',
  'yml',
  'go',
  'rs',
  'rb',
  'php',
  'java',
  'kt',
  'css',
  'scss',
  'xml',
]);

function isLikelyDocument(text: string): boolean {
  const trimmed = text.trimStart();
  if (!/^#\s/.test(trimmed)) return false;
  return trimmed.length >= 60;
}

function baseFileName(fileName: string): string {
  const ext = fileExtension(fileName);
  if (!ext) return fileName;
  return fileName.slice(0, fileName.length - ext.length - 1);
}

export const previewUtils = {
  detectPreviewKind,
  extractTableFromNode,
  parseCsv,
  buildCsv,
  buildTsv,
  languageToExtension,
  languageLabel,
  countLines,
  numericColumns,
  jsonSize,
  jsonToTable,
  isShortSnippet,
  parseJsonSafe,
  splitDocument,
  parseEmail,
  htmlTitle,
  isRenderableSvg,
  formatBytes,
  imageCardWidth,
  detectFileKind,
  fileExtension,
  baseFileName,
  isLikelyDocument,
};

export type PreviewKind =
  | 'html'
  | 'svg'
  | 'csv'
  | 'email'
  | 'json'
  | 'markdown'
  | 'mermaid'
  | 'code';

export type EmailParts = {
  subject: string | null;
  to: string | null;
  body: string;
};

export type ImageSize = { width: number; height: number };

export type TableData = {
  headers: string[];
  rows: string[][];
};

export type FileKind =
  | 'image'
  | 'html'
  | 'csv'
  | 'json'
  | 'markdown'
  | 'code'
  | 'text'
  | 'binary';

export type HastNode = {
  type: string;
  tagName?: string;
  value?: string;
  children?: HastNode[];
  position?: { start: { line: number }; end: { line: number } };
};
