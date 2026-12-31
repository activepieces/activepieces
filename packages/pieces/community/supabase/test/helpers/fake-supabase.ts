import { vi } from 'vitest';

const PROJECT_URL = 'https://demo-project.supabase.co';

const TABLE_DEFINITION = {
  required: ['id'],
  properties: {
    id: { type: 'integer', format: 'bigint', description: 'Note:\nThis is a Primary Key.<pk/>' },
    title: { type: 'string', format: 'text' },
    email: { type: 'string', format: 'text' },
    external_id: { type: 'integer', format: 'bigint' },
    price: { type: 'number', format: 'numeric' },
    is_active: { type: 'boolean', format: 'boolean', default: true },
    tags: { type: 'array', format: 'text[]', items: { type: 'string' } },
    meta: { format: 'jsonb' },
    due_on: { type: 'string', format: 'date' },
    created_at: { type: 'string', format: 'timestamp with time zone' },
    updated_at: { type: 'string', format: 'timestamp with time zone' },
    order_created_at: { type: 'string', format: 'timestamp with time zone' },
  },
};

function install({ schemaStatus = 200, schemaError, rows = [], contentRange, columnFunction, definition = TABLE_DEFINITION, tableAnswer }: InstallParams = {}): RecordedRequest[] {
  const requests: RecordedRequest[] = [];
  vi.stubGlobal('fetch', async (input: string | URL | Request, init: RequestInit = {}) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const body = await request.clone().text();
    requests.push({ method: request.method, url, headers: request.headers, body });

    const isWrongKey = (schemaStatus === 401 || schemaStatus === 403) && !schemaError;
    if (isWrongKey) {
      return json({ status: schemaStatus, body: { message: 'Invalid API key' } });
    }
    if (url.pathname === '/rest/v1/') {
      return schemaStatus === 200
        ? json({ body: { paths: { '/customers': {}, '/orders': {} }, definitions: { customers: definition } } })
        : json({ status: schemaStatus, body: schemaError ?? { message: 'Invalid API key' } });
    }
    if (columnFunction && url.pathname === '/rest/v1/rpc/get_table_columns') {
      return json({ body: columnFunction });
    }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      return json({ status: 404, body: { code: 'PGRST202', message: 'Could not find the function' } });
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/')) {
      return json({ body: { signedURL: '/object/sign/files/x?token=t' } });
    }
    if (url.pathname.startsWith('/storage/v1/object/') && request.method === 'GET') {
      return new Response('data', { headers: { 'content-type': 'application/pdf' } });
    }
    if (url.pathname.startsWith('/storage/v1/')) {
      return json({ body: { Id: 'file-1', Key: 'files/x', path: 'x' } });
    }
    if (tableAnswer) {
      return json(tableAnswer);
    }
    return json({ body: rows, headers: contentRange ? { 'content-range': contentRange } : {} });
  });
  return requests;
}

function json({ status = 200, body, headers = {} }: JsonParams): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

function auth(apiKey = 'eyJ.fake.key') {
  return { type: 'CUSTOM_AUTH', props: { url: PROJECT_URL, apiKey } };
}

function run({ step, propsValue, extra = {} }: RunParams): Promise<unknown> {
  return step.run({ auth: auth(), propsValue, ...extra } as never);
}

async function fields({ property, input = {} }: FieldsParams): Promise<Record<string, FieldLike>> {
  const loaded = await property.props({ auth: auth(), table_name: 'customers', ...input } as never, {} as never);
  return loaded as Record<string, FieldLike>;
}

function rowRequest(requests: RecordedRequest[]): RecordedRequest {
  const found = requests.find(({ url }) => /^\/rest\/v1\/(?!rpc\/).+/.test(url.pathname));
  if (!found) {
    throw new Error('No row request was sent');
  }
  return found;
}

const SCHEMA_CLOSED = {
  message: 'Access to schema is forbidden',
  hint: 'Accessing the schema via the Data API is only allowed using a secret API key.',
};

export const fakeSupabase = { SCHEMA_CLOSED, TABLE_DEFINITION, install, auth, run, fields, rowRequest, PROJECT_URL };

export type RecordedRequest = { method: string; url: URL; headers: Headers; body: string };
type FieldLike = { type: string; description?: string };
type InstallParams = { schemaStatus?: number; schemaError?: unknown; rows?: unknown[]; contentRange?: string; columnFunction?: unknown[]; definition?: object; tableAnswer?: { status: number; body: unknown } };
type JsonParams = { status?: number; body: unknown; headers?: Record<string, string> };
type RunParams = { step: { run: (context: never) => Promise<unknown> }; propsValue: unknown; extra?: object };
type FieldsParams = { property: { props: (values: never, context: never) => Promise<unknown> }; input?: object };
