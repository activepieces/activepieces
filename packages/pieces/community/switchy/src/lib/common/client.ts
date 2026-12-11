import { httpClient, HttpError, HttpMethod } from '@activepieces/pieces-common';

export const switchyApi = {
  REST_URL: 'https://api.switchy.io/v1',
  GRAPHQL_URL: 'https://graphql.switchy.io/v1/graphql',
  call,
  graphql,
  findLinks,
  pixelEntries,
  linkChanges,
  linkOutput,
  isRecord,
  records,
  text,
  strings,
  integer,
};

async function call({
  token,
  method,
  path,
  body,
}: {
  token: string;
  method: HttpMethod;
  path: string;
  body: Record<string, unknown>;
}): Promise<unknown> {
  return send({ token, method, url: `${switchyApi.REST_URL}${path}`, body });
}

async function graphql({
  token,
  query,
  variables,
}: {
  token: string;
  query: string;
  variables?: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const body = await send({
    token,
    method: HttpMethod.POST,
    url: switchyApi.GRAPHQL_URL,
    body: { query, ...(variables === undefined ? {} : { variables }) },
  });
  const result = isRecord(body) ? body : {};
  const data = result['data'];
  const refusal = reasonOf(result);
  if (refusal !== undefined && refusal.includes(NO_ACCESS_MARKER)) {
    throw new SwitchyApiError({ message: TOKEN_REFUSED, status: 401 });
  }
  if (refusal !== undefined || !isRecord(data)) {
    throw new SwitchyApiError({
      message: `Switchy did not answer the request. Check that the API token was generated in the workspace you want to use, under Settings > Integrations.${
        refusal === undefined ? '' : ` Switchy said: ${refusal}`
      }`,
      status: 200,
    });
  }
  return data;
}

async function findLinks({
  token,
  search,
  domain,
  folderId,
  limit,
}: {
  token: string;
  search: string | undefined;
  domain: string | undefined;
  folderId: number | undefined;
  limit: number;
}): Promise<Record<string, unknown>[]> {
  const variables = {
    limit,
    ...(search === undefined ? {} : { search: `%${search}%` }),
    ...(domain === undefined ? {} : { domain }),
    ...(folderId === undefined ? {} : { folderId }),
  };
  const filters = LINK_FILTERS.filter((filter) => filter.variable in variables);
  const declarations = ['$limit: Int!', ...filters.map((filter) => filter.declaration)].join(', ');
  const where = filters.length === 0 ? '' : `where: {${filters.map((filter) => filter.where).join(', ')}}, `;
  const data = await graphql({
    token,
    query: `query (${declarations}) { links(${where}order_by: {createdDate: desc}, limit: $limit) { ${LINK_COLUMNS} } }`,
    variables,
  });
  return records(data['links']).map(linkRow);
}

async function pixelEntries({ token, ids }: { token: string; ids: string[] }): Promise<Record<string, unknown>[]> {
  if (ids.length === 0) {
    return [];
  }
  const data = await graphql({ token, query: PIXELS_QUERY });
  const pixels = records(data['pixels']);
  return ids.map((id) => {
    const pixel = pixels.find((item) => text(item['id']) === id);
    if (pixel === undefined) {
      throw new Error(`Switchy has no pixel with the ID ${id} in this workspace. Choose the pixels again.`);
    }
    return { platform: pixel['platform'], value: pixel['value'], id: pixel['id'], workspaceId: pixel['workspaceId'] };
  });
}

function linkChanges({ fields }: { fields: LinkFields }): Record<string, unknown> {
  const title = text(fields.title);
  const description = text(fields.description);
  const image = text(fields.image);
  const note = text(fields.note);
  const tags = strings(fields.tags);
  const password = text(fields.password);
  const folderId = integer(fields.folderId);
  const expiresAt = text(fields.expiresAt);
  const expiredUrl = text(fields.expiredUrl);
  if ((expiresAt === undefined) !== (expiredUrl === undefined)) {
    throw new Error('Fill in both Expiry Date and URL After Expiry, or leave both empty. Switchy needs the two together.');
  }
  const expiry = expiresAt === undefined ? undefined : new Date(expiresAt);
  if (expiry !== undefined && Number.isNaN(expiry.getTime())) {
    throw new Error('Expiry Date is not a date Switchy can read. Use a date like 2027-01-31T09:00:00Z.');
  }
  return {
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description }),
    ...(image === undefined ? {} : { image }),
    ...(tags.length > 0 ? { tags } : {}),
    ...(note === undefined ? {} : { note }),
    ...(folderId === undefined ? {} : { folderId }),
    ...(expiry === undefined || expiredUrl === undefined
      ? {}
      : { linkExpiration: { enable: true, end: expiry.toISOString(), url: expiredUrl, timezone: EXPIRY_TIMEZONE } }),
    ...(password === undefined ? {} : { passwordProtect: { enable: true, password } }),
  };
}

function linkOutput({
  body,
  domain,
  slug,
}: {
  body: unknown;
  domain: string | undefined;
  slug: string | undefined;
}): Record<string, unknown> {
  const answer = isRecord(body) ? body : {};
  const link = isRecord(answer['link']) ? answer['link'] : answer;
  const linkDomain = text(link['domain']) ?? domain;
  const linkSlug = text(link['id']) ?? slug;
  return {
    short_url: linkDomain === undefined || linkSlug === undefined ? null : `https://${linkDomain}/${linkSlug}`,
    domain: linkDomain ?? null,
    slug: linkSlug ?? null,
    ...flatten({ value: link, prefix: '' }),
  };
}

function linkRow(link: Record<string, unknown>): Record<string, unknown> {
  const domain = text(link['domain']);
  const slug = text(link['id']);
  return {
    short_url: domain === undefined || slug === undefined ? null : `https://${domain}/${slug}`,
    domain: domain ?? null,
    slug: slug ?? null,
    uniq: link['uniq'] ?? null,
    url: link['url'] ?? null,
    title: link['title'] ?? null,
    name: link['name'] ?? null,
    description: link['description'] ?? null,
    image: link['image'] ?? null,
    note: link['note'] ?? null,
    tags: strings(link['tags']).join(', '),
    folder_id: link['folderId'] ?? null,
    clicks: link['clicks'] ?? null,
    created_date: link['createdDate'] ?? null,
    masking: link['masking'] ?? null,
    show_gdpr: link['showGDPR'] ?? null,
  };
}

async function send({
  token,
  method,
  url,
  body,
}: {
  token: string;
  method: HttpMethod;
  url: string;
  body: Record<string, unknown>;
}): Promise<unknown> {
  try {
    const response = await httpClient.sendRequest({
      method,
      url,
      headers: { 'Api-Authorization': token },
      body,
      timeout: REQUEST_TIMEOUT_MS,
    });
    return response.body;
  } catch (error) {
    if (!(error instanceof HttpError)) {
      throw error;
    }
    throw new SwitchyApiError({
      message: describeFailure({ status: error.response.status, body: error.response.body }),
      status: error.response.status,
    });
  }
}

function describeFailure({ status, body }: { status: number; body: unknown }): string {
  const reason = reasonOf(body);
  if (status === 401 || (status === 403 && reason === undefined)) {
    return TOKEN_REFUSED;
  }
  if (status === 429) {
    return 'Switchy rate limit reached. Switchy limits how many links a workspace can create per hour and per day. Wait a while and try again.';
  }
  if (reason !== undefined) {
    return `Switchy refused the request: ${reason}`;
  }
  if (status === 404) {
    return 'Switchy could not find that link. Check the domain and the slug.';
  }
  return `Switchy answered with HTTP ${status}.`;
}

function reasonOf(body: unknown): string | undefined {
  if (typeof body === 'string') {
    const plain = body.trim();
    return plain.length > 0 && plain.length <= MAX_PLAIN_REASON_LENGTH && !plain.startsWith('<') ? plain : undefined;
  }
  const details = isRecord(body) ? body : {};
  const error = details['error'];
  return (
    text(error) ??
    (isRecord(error) ? text(error['message']) : undefined) ??
    text(details['message']) ??
    records(details['errors']).flatMap((item) => text(item['message']) ?? [])[0]
  );
}

function flatten({ value, prefix }: { value: Record<string, unknown>; prefix: string }): Record<string, unknown> {
  return Object.entries(value).reduce<Record<string, unknown>>((flat, [key, item]) => {
    const name = `${prefix}${snakeCase(key)}`;
    if (SECRET_KEYS.includes(key.toLowerCase())) {
      return flat;
    }
    if (isRecord(item)) {
      return { ...flat, ...flatten({ value: item, prefix: `${name}_` }) };
    }
    if (Array.isArray(item)) {
      return { ...flat, [name]: item.some((entry) => typeof entry === 'object' && entry !== null) ? JSON.stringify(item) : item.join(', ') };
    }
    return { ...flat, [name]: item };
  }, {});
}

function snakeCase(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => text(item) ?? []);
}

function integer(value: unknown): number | undefined {
  const digits = text(value);
  return digits !== undefined && /^\d+$/.test(digits) ? Number(digits) : undefined;
}

const REQUEST_TIMEOUT_MS = 30000;
const EXPIRY_TIMEZONE = 1;
const MAX_PLAIN_REASON_LENGTH = 300;
const SECRET_KEYS = ['password'];
const PIXELS_QUERY = 'query { pixels { id platform value workspaceId } }';
const LINK_COLUMNS = 'id domain uniq url title name description image note tags folderId clicks createdDate masking showGDPR';
const LINK_FILTERS = [
  {
    variable: 'search',
    declaration: '$search: String!',
    where: '_or: [{url: {_ilike: $search}}, {id: {_ilike: $search}}, {title: {_ilike: $search}}, {name: {_ilike: $search}}]',
  },
  { variable: 'domain', declaration: '$domain: String!', where: 'domain: {_eq: $domain}' },
  { variable: 'folderId', declaration: '$folderId: Int!', where: 'folderId: {_eq: $folderId}' },
];

const TOKEN_REFUSED =
  'Switchy did not accept the API token. In Switchy, open the workspace you want to use, go to Settings > Integrations and generate a token. A token works for one workspace only.';
const NO_ACCESS_MARKER = "not found in type: 'query_root'";

type LinkFields = {
  title?: unknown;
  description?: unknown;
  image?: unknown;
  tags?: unknown;
  note?: unknown;
  folderId?: unknown;
  expiresAt?: unknown;
  expiredUrl?: unknown;
  password?: unknown;
};

export class SwitchyApiError extends Error {
  readonly status: number;

  constructor({ message, status }: { message: string; status: number }) {
    super(message);
    this.name = 'SwitchyApiError';
    this.status = status;
  }
}
