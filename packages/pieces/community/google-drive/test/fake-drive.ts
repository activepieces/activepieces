import { FilesService, InputPropertyMap, StaticPropsValue } from '@activepieces/pieces-framework';
import { vi } from 'vitest';
import type * as AuthModule from '../src/lib/auth';
import { driveTestContext } from './drive-test-context';

const state: DriveState = emptyState();

function emptyState(): DriveState {
  return { files: new Map(), permissions: new Map(), requests: [], written: [], writeLimitBytes: undefined, onShare: undefined, onList: undefined, onLookup: undefined };
}

function reset(): void {
  Object.assign(state, emptyState());
  vi.stubGlobal('fetch', vi.fn((input: FetchInput, init?: FetchInit) => handle({ input, init })));
}

function addFile(file: Partial<FakeFile> & { id: string }): FakeFile {
  const mimeType = file.mimeType ?? 'application/pdf';
  const isBinary = !mimeType.startsWith('application/vnd.google-apps.');
  const full: FakeFile = {
    kind: 'drive#file',
    name: file.id,
    parents: ['my-root'],
    trashed: false,
    starred: false,
    shared: false,
    createdTime: '2026-08-20T09:12:44.000Z',
    modifiedTime: '2026-08-21T09:12:44.000Z',
    webViewLink: `https://drive.google.com/file/d/${file.id}/view`,
    iconLink: 'https://drive.example/icon.png',
    ...(isBinary ? { size: '5', webContentLink: `https://drive.google.com/uc?id=${file.id}`, fileExtension: 'pdf' } : {}),
    ...(file.driveId ? {} : { owners: [{ displayName: 'Jane Doe', emailAddress: 'jane.doe@example.com', me: true }] }),
    lastModifyingUser: { displayName: 'Jane Doe', emailAddress: 'jane.doe@example.com' },
    ...file,
    mimeType,
  };
  state.files.set(full.id, full);
  return full;
}

function patchAuth(actual: typeof AuthModule): typeof AuthModule {
  return {
    ...actual,
    createGoogleClient: async (auth) => {
      const client = await actual.createGoogleClient(auth);
      client.transporter.defaults.fetchImplementation = (input: FetchInput, init?: FetchInit) => handle({ input, init });
      return client;
    },
  };
}

const files: FilesService = {
  write: async ({ fileName, data }) => {
    const bytes = await driveTestContext.drainToBuffer(data);
    if (state.writeLimitBytes !== undefined && bytes.length > state.writeLimitBytes) {
      throw new Error('File size is larger than the maximum supported size');
    }
    state.written.push({ fileName, text: bytes.toString('utf-8') });
    return `https://files.example/${fileName}`;
  },
  upload: async () => {
    throw new Error('files.upload is not used by the Drive actions');
  },
};

function step<Props extends InputPropertyMap>({ action, propsValue }: StepCall<Props>): () => Promise<unknown> {
  return () => action.run(driveTestContext.actionContext({ action, propsValue, files }));
}

async function handle({ input, init }: { input: FetchInput; init: FetchInit | undefined }): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  const query = Object.fromEntries(url.searchParams);
  const body = metadataOf(await bodyText(init?.body));
  state.requests.push({ method, path: url.pathname, query, body });
  const match = /\/drive\/v3\/files(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(url.pathname);
  if (!match) {
    return failure({ status: 404, message: `unexpected ${method} ${url.pathname}` });
  }
  const [, id, sub, subId] = match;
  if (id === undefined) {
    return method === 'GET' ? list(query) : create({ body, query });
  }
  const refused = method === 'GET' && !sub && query['alt'] !== 'media' ? state.onLookup?.(id) : undefined;
  if (refused) {
    return failure(refused);
  }
  const file = state.files.get(id === 'root' ? 'my-root' : decodeURIComponent(id));
  if (!file || (file.driveId && sub !== 'export' && query['supportsAllDrives'] !== 'true')) {
    return failure({ status: 404, message: `File not found: ${id}.`, reason: 'notFound' });
  }
  if (sub === 'permissions') {
    return permissions({ method, file, body, query, permissionId: subId });
  }
  if (sub === 'export') {
    return exportFile({ file, mimeType: query['mimeType'] });
  }
  if (sub === 'copy') {
    return create({ body: { ...body, mimeType: body['mimeType'] ?? file.mimeType }, query });
  }
  if (method === 'DELETE') {
    state.files.delete(file.id);
    return new Response(null, { status: 204 });
  }
  if (method === 'PATCH') {
    const updated = { ...file, ...body, parents: movedParents({ file, query }) };
    state.files.set(file.id, updated);
    return json(project({ value: updated, fields: query['fields'], defaults: FILE_DEFAULTS }));
  }
  if (query['alt'] === 'media') {
    return file.mimeType.startsWith('application/vnd.google-apps.')
      ? failure({ status: 403, message: BINARY_ONLY, reason: 'fileNotDownloadable' })
      : new Response(file.bytes ?? `bytes of ${file.id}`);
  }
  return json(project({ value: file, fields: query['fields'], defaults: FILE_DEFAULTS }));
}

function movedParents({ file, query }: { file: FakeFile; query: Record<string, string> }): string[] {
  const removed = (query['removeParents'] ?? '').split(',');
  const added = (query['addParents'] ?? '').split(',').filter((parent) => parent.trim()).map((parent) => (parent === 'root' ? 'my-root' : parent));
  const parents = [...file.parents.filter((parent) => !removed.includes(parent)), ...added];
  return parents.length > 0 ? parents : ['my-root'];
}

function create({ body, query }: { body: Record<string, unknown>; query: Record<string, string> }): Response {
  const parents = Array.isArray(body['parents']) ? body['parents'].map(String) : ['my-root'];
  const parent = state.files.get(parents[0]);
  if (parent?.driveId && query['supportsAllDrives'] !== 'true') {
    return failure({ status: 404, message: `File not found: ${parents[0]}.`, reason: 'notFound' });
  }
  const file = addFile({
    id: `new-${state.files.size + 1}`,
    name: String(body['name'] ?? 'Untitled'),
    mimeType: String(body['mimeType'] ?? 'application/octet-stream'),
    parents,
    driveId: parent?.driveId,
  });
  return json(project({ value: file, fields: query['fields'], defaults: FILE_DEFAULTS }));
}

function list(query: Record<string, string>): Response {
  const scripted = state.onList?.(query);
  if (scripted) {
    return json(projectList({ listing: scripted, fields: query['fields'] }));
  }
  if (/fullText\s*(=|!=|<|>)/.test(query['q'] ?? '')) {
    return failure({ status: 500, message: 'Internal Error', reason: 'internalError' });
  }
  const shared = query['includeItemsFromAllDrives'] === 'true' && query['supportsAllDrives'] === 'true';
  const matches = [...state.files.values()]
    .filter((file) => (file.driveId ? shared && (query['corpora'] !== 'drive' || query['driveId'] === file.driveId) : query['corpora'] !== 'drive'))
    .filter((file) => matchesQuery({ q: query['q'] ?? '', file }));
  return json(projectList({ listing: { files: matches, incompleteSearch: false }, fields: query['fields'] }));
}

function projectList({ listing, fields }: { listing: FakeListing; fields: string | undefined }): Record<string, unknown> {
  const fileFields = /files\(((?:[^()]|\([^()]*\))*)\)/.exec(fields ?? '')?.[1];
  const value = { ...listing, files: listing.files.map((file) => project({ value: file, fields: fileFields, defaults: FILE_DEFAULTS })) };
  return fields ? project({ value, fields, defaults: [] }) : value;
}

function permissions({ method, file, body, query, permissionId }: { method: string; file: FakeFile; body: Record<string, unknown>; query: Record<string, string>; permissionId: string | undefined }): Response {
  const current = state.permissions.get(file.id) ?? [];
  if (method === 'GET') {
    const start = Number(query['pageToken'] ?? 0);
    const size = file.driveId ? 100 : current.length;
    const inner = /permissions\(((?:[^()]|\([^()]*\))*)\)/.exec(query['fields'] ?? '')?.[1];
    const value = {
      permissions: current.slice(start, start + size).map((permission) => project({ value: permission, fields: inner, defaults: PERMISSION_DEFAULTS })),
      nextPageToken: start + size < current.length ? String(start + size) : undefined,
    };
    return json(query['fields'] ? project({ value, fields: query['fields'], defaults: [] }) : value);
  }
  if (method === 'DELETE') {
    state.permissions.set(file.id, current.filter((permission) => permission.id !== permissionId));
    return new Response(null, { status: 204 });
  }
  if (method === 'PATCH') {
    const updated = current.map((permission) => (permission.id === permissionId ? { ...permission, role: String(body['role']) } : permission));
    state.permissions.set(file.id, updated);
    return json(project({ value: updated.find((permission) => permission.id === permissionId) ?? {}, fields: query['fields'], defaults: PERMISSION_DEFAULTS }));
  }
  const outcome = state.onShare?.();
  if (outcome && !outcome.shared) {
    return failure({ status: 400, message: 'Bad Request', reason: 'invalidSharingRequest', innerMessage: outcome.innerMessage });
  }
  const created: FakePermission = {
    kind: 'drive#permission',
    id: body['type'] === 'anyone' ? 'anyoneWithLink' : `perm-${current.length + 1}`,
    type: String(body['type']),
    role: String(body['role']),
    ...(typeof body['emailAddress'] === 'string' ? { emailAddress: body['emailAddress'], displayName: 'Jane Doe' } : { allowFileDiscovery: false }),
  };
  state.permissions.set(file.id, [...current, created]);
  return outcome
    ? failure({ status: 400, message: 'Bad Request', reason: 'invalidSharingRequest', innerMessage: outcome.innerMessage })
    : json(project({ value: created, fields: query['fields'], defaults: PERMISSION_DEFAULTS }));
}

function exportFile({ file, mimeType }: { file: FakeFile; mimeType: string }): Response {
  return (EXPORT_FORMATS[file.mimeType] ?? []).includes(mimeType)
    ? new Response(`${mimeType} export of ${file.id}`)
    : failure({ status: 400, message: 'The requested conversion is not supported.', reason: 'badRequest' });
}

function project({ value, fields, defaults }: { value: object; fields: string | undefined; defaults: string[] }): Record<string, unknown> {
  const wanted = fields === '*' ? undefined : fields ? topLevelNames(fields) : defaults;
  return Object.fromEntries(Object.entries(value).filter(([key, entry]) => entry !== undefined && key !== 'bytes' && (wanted === undefined || wanted.includes(key))));
}

function topLevelNames(fields: string): string[] {
  const flat = fields.replace(/\([^()]*\)/g, '').replace(/\([^()]*\)/g, '');
  return flat.split(',').map((name) => name.trim().split('/')[0]);
}

function matchesQuery({ q, file }: { q: string; file: FakeFile }): boolean {
  const tokens = q.match(/'(?:\\.|[^'\\])*'|\(|\)|!=|>=|<=|=|<|>|[^\s()=<>!']+/g) ?? [];
  const cursor = { position: 0 };
  const peek = () => tokens[cursor.position];
  const take = () => tokens[cursor.position++] ?? '';
  const parseOr = (): boolean => {
    let result = parseAnd();
    while (peek() === 'or') {
      take();
      const right = parseAnd();
      result = result || right;
    }
    return result;
  };
  const parseAnd = (): boolean => {
    let result = parseTerm();
    while (peek() === 'and') {
      take();
      const right = parseTerm();
      result = result && right;
    }
    return result;
  };
  const parseTerm = (): boolean => {
    if (peek() === '(') {
      take();
      const inner = parseOr();
      take();
      return inner;
    }
    const left = take();
    const operator = take();
    const right = take();
    return operator === 'in'
      ? file.parents.includes(literal(left))
      : compare({ actual: Reflect.get(file, left === 'fullText' ? 'name' : left), operator, expected: literal(right) });
  };
  return tokens.length === 0 || parseOr();
}

function literal(token: string): string {
  return token.replace(/^'|'$/g, '').replace(/\\(.)/g, '$1');
}

function compare({ actual, operator, expected }: { actual: unknown; operator: string; expected: string }): boolean {
  const value = String(actual ?? '');
  if (operator === 'contains') {
    const text = expected.replace(/"/g, '').toLowerCase();
    return value.toLowerCase().split(/[\s_]+/).some((_word, index, words) => words.slice(index).join(' ').startsWith(text));
  }
  if (operator === '=') return value === expected;
  if (operator === '!=') return value !== expected;
  if (operator === '>') return value > expected;
  if (operator === '>=') return value >= expected;
  return operator === '<' ? value < expected : value <= expected;
}

async function bodyText(body: unknown): Promise<string> {
  if (typeof body === 'string') return body;
  if (body instanceof Uint8Array) return Buffer.from(body).toString('utf-8');
  if (isChunkSource(body)) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString('utf-8');
  }
  return '';
}

function isChunkSource(body: unknown): body is AsyncIterable<Uint8Array> {
  return typeof body === 'object' && body !== null && Symbol.asyncIterator in body;
}

function metadataOf(text: string): Record<string, unknown> {
  const line = text.split(/\r?\n/).find((candidate) => candidate.startsWith('{'));
  return line === undefined ? {} : JSON.parse(line);
}

function json(value: unknown): Response {
  return new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
}

function failure({ status, message, reason, innerMessage }: FakeFailure): Response {
  return new Response(
    JSON.stringify({ error: { code: status, message, errors: [{ domain: 'global', reason, message: innerMessage ?? message }] } }),
    { status, statusText: status === 403 ? 'Forbidden' : undefined, headers: { 'content-type': 'application/json' } }
  );
}

const FILE_DEFAULTS = ['kind', 'id', 'name', 'mimeType'];
const PERMISSION_DEFAULTS = ['kind', 'id', 'type', 'role'];
const BINARY_ONLY = 'Only files with binary content can be downloaded. Use Export with Docs Editors files.';
const OOXML = 'application/vnd.openxmlformats-officedocument';
const EXPORT_FORMATS: Record<string, string[] | undefined> = {
  'application/vnd.google-apps.document': [`${OOXML}.wordprocessingml.document`, 'application/pdf', 'text/plain', 'text/markdown', 'text/html'],
  'application/vnd.google-apps.spreadsheet': [`${OOXML}.spreadsheetml.sheet`, 'application/pdf', 'text/csv'],
  'application/vnd.google-apps.presentation': [`${OOXML}.presentationml.presentation`, 'application/vnd.oasis.opendocument.presentation', 'application/pdf', 'text/plain'],
  'application/vnd.google-apps.drawing': ['application/pdf', 'image/jpeg', 'image/png', 'image/svg+xml'],
};

export const fakeDrive = { state, reset, addFile, patchAuth, files, step };

export type FakeFile = {
  id: string;
  kind: string;
  name: string;
  mimeType: string;
  parents: string[];
  trashed: boolean;
  createdTime: string;
  modifiedTime: string;
  driveId?: string;
  shortcutDetails?: { targetId: string; targetMimeType: string };
  bytes?: string;
  [key: string]: unknown;
};

type FetchInput = string | URL | Request;

type FetchInit = { method?: string; body?: unknown };

type StepCall<Props extends InputPropertyMap> = {
  action: { props: Props; run: (context: ReturnType<typeof driveTestContext.actionContext<Props>>) => Promise<unknown> };
  propsValue: StaticPropsValue<Props>;
};

type FakePermission = { id: string; type: string; role: string; emailAddress?: string; [key: string]: unknown };

type FakeFailure = { status: number; message: string; reason?: string; innerMessage?: string };

type FakeListing = { files: FakeFile[]; incompleteSearch?: boolean; nextPageToken?: string };

type DriveState = {
  files: Map<string, FakeFile>;
  permissions: Map<string, FakePermission[]>;
  requests: { method: string; path: string; query: Record<string, string>; body: Record<string, unknown> }[];
  written: { fileName: string; text: string }[];
  writeLimitBytes: number | undefined;
  onShare: (() => { shared: boolean; innerMessage: string }) | undefined;
  onLookup: ((id: string) => FakeFailure | undefined) | undefined;
  onList: ((query: Record<string, string>) => FakeListing | undefined) | undefined;
};
