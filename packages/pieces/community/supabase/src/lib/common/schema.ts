import { isNil } from '@activepieces/pieces-framework';
import { DEFAULT_SCHEMA, supabaseClient, SupabaseCredentials } from './client';
import { isRecord } from './is-record';

export const supabaseSchema = {
  async tables({ auth, schema }: SchemaParams): Promise<string[]> {
    const fromFunction = await callFunction({ auth, schema, name: 'get_public_tables' });
    const listed = fromFunction.map(tableNameOf).filter((name) => name.length > 0);
    return listed.length > 0 ? listed : Object.keys(await fetchDefinitions({ auth, schema })).sort();
  },
  async columns({ auth, schema, table }: TableParams): Promise<SupabaseColumn[]> {
    const fromFunction = await columnsFromFunction({ auth, schema, table });
    return fromFunction.length > 0 ? fromFunction : columnsFromApi({ auth, schema, table });
  },
  async primaryKey({ auth, schema, table }: TableParams): Promise<string[]> {
    try {
      const columns = await columnsFromApi({ auth, schema, table });
      return columns.filter(({ isPrimaryKey }) => isPrimaryKey).map(({ name }) => name);
    } catch (error) {
      if (error instanceof SchemaNotReadableError) {
        return [];
      }
      throw error;
    }
  },
  lookup(params: TableParams): ColumnLookup {
    let found: ReturnType<ColumnLookup> | undefined;
    return () => (found ??= describeTable(params));
  },
  failureReason({ response, text }: { response: Response; text: string }): string {
    const { message, hint } = supabaseSchema.parseObject(text);
    const reason = [message, hint]
      .map((part) => (typeof part === 'string' ? withoutFinalStop(part) : ''))
      .filter((part) => part.length > 0)
      .join('. ');
    return reason || withoutFinalStop(text) || `HTTP ${response.status}`;
  },
  parseObject(text: string): Record<string, unknown> {
    try {
      const parsed: unknown = JSON.parse(text);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  },
};

async function describeTable(params: TableParams): Promise<TableKnowledge> {
  try {
    return { columns: await columnsFromApi(params), knowsPrimaryKey: true };
  } catch (error) {
    const columns = await columnsFromFunction(params);
    const reason = error instanceof Error ? error.message : String(error);
    return columns.length > 0 ? { columns, knowsPrimaryKey: false } : { reason };
  }
}

async function columnsFromFunction({ auth, schema, table }: TableParams): Promise<SupabaseColumn[]> {
  const columns = await callFunction({
    auth,
    schema,
    name: 'get_table_columns',
    args: { p_table_name: table },
  });
  return columns.filter(isRecord).flatMap((column) => {
    const name = textOrNull(column['column_name']);
    if (name === null) {
      return [];
    }
    const dataType = textOrNull(column['data_type']) ?? 'unknown';
    const hasDefault = !isNil(column['column_default']);
    return [
      {
        name,
        type: dataType,
        dataType,
        format: textOrNull(column['format']),
        description: textOrNull(column['description']),
        isNullable: column['is_nullable'] !== 'NO',
        hasDefault,
        hasGeneratedDefault: isGenerated(column['column_default']),
        isPrimaryKey: false,
      },
    ];
  });
}

async function columnsFromApi({ auth, schema, table }: TableParams): Promise<SupabaseColumn[]> {
  const definitions = await fetchDefinitions({ auth, schema });
  const definition = definitions[table];
  if (!isRecord(definition) || !isRecord(definition['properties'])) {
    throw new SchemaNotReadableError(`Table '${table}' not found in the '${schema || DEFAULT_SCHEMA}' schema.`);
  }
  const required = Array.isArray(definition['required']) ? definition['required'] : [];
  return Object.entries(definition['properties']).map(([name, value]) => {
    const column = isRecord(value) ? value : {};
    const dataType = textOrNull(column['type']) ?? 'unknown';
    const format = textOrNull(column['format']);
    const description = textOrNull(column['description']);
    const hasDefault = !isNil(column['default']);
    return {
      name,
      type: format ?? dataType,
      dataType,
      format,
      description,
      isNullable: !required.includes(name),
      hasDefault,
      hasGeneratedDefault: isGenerated(column['default']),
      isPrimaryKey: description?.includes('<pk/>') ?? false,
    };
  });
}

async function callFunction({ auth, schema, name, args }: FunctionParams): Promise<unknown[]> {
  if ((schema || DEFAULT_SCHEMA) !== DEFAULT_SCHEMA) {
    return [];
  }
  const { data, error } = await supabaseClient.create({ auth }).rpc(name, args);
  return !error && Array.isArray(data) ? data : [];
}

async function fetchDefinitions({ auth, schema }: SchemaParams): Promise<Record<string, unknown>> {
  const { response, text } = await requestSchema({ auth, schema, attempt: 1 });
  if (response.ok) {
    const { definitions } = supabaseSchema.parseObject(text);
    return isRecord(definitions) ? definitions : {};
  }
  const reason = supabaseClient.redact({
    text: supabaseSchema.failureReason({ response, text }),
    apiKey: auth.apiKey,
  });
  const message = `Supabase did not return the database schema (${response.status}): ${reason}.`;
  const isRefused = response.status === 401 || response.status === 403 || /schema is forbidden/i.test(reason);
  if (isRefused) {
    throw new SchemaNotReadableError(`${message} ${KEY_ADVICE}`);
  }
  throw response.status === 404 ? new SchemaNotReadableError(message) : new Error(message);
}

async function requestSchema({ auth, schema, attempt }: SchemaParams & { attempt: number }): Promise<SchemaAnswer> {
  const headers = supabaseClient.headers({ apiKey: auth.apiKey });
  const isLastAttempt = attempt >= MAX_ATTEMPTS;
  try {
    const response = await fetch(new URL('/rest/v1/', auth.url), {
      headers: { ...headers, Accept: 'application/openapi+json', 'Accept-Profile': schema || DEFAULT_SCHEMA },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    if (isLastAttempt || (response.status !== 429 && response.status < 500)) {
      return { response, text };
    }
  } catch (error) {
    if (isLastAttempt) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Could not load the database schema from Supabase: ${supabaseClient.redact({ text: reason, apiKey: auth.apiKey })}`
      );
    }
  }
  await new Promise((resolve) => setTimeout(resolve, attempt * RETRY_DELAY_MS));
  return requestSchema({ auth, schema, attempt: attempt + 1 });
}

function withoutFinalStop(text: string): string {
  return text.trim().replace(/\.+$/, '');
}

function isGenerated(columnDefault: unknown): boolean {
  return (
    typeof columnDefault === 'string' &&
    /^\(*(?:"?\w+"?\.)?(?:nextval|gen_random_uuid|uuid_generate_\w+|uuidv[47])\(/i.test(columnDefault.trim())
  );
}

function tableNameOf(table: unknown): string {
  if (typeof table === 'string') {
    return table;
  }
  return isRecord(table) ? textOrNull(table['table_name']) ?? textOrNull(table['name']) ?? '' : '';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

class SchemaNotReadableError extends Error {}

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 400;
const TIMEOUT_MS = 10_000;
const KEY_ADVICE = 'Check the API key: listing tables and columns needs a secret key or the Service Role Key.';

export type SupabaseColumn = {
  name: string;
  type: string;
  dataType: string;
  format: string | null;
  description: string | null;
  isNullable: boolean;
  hasDefault: boolean;
  hasGeneratedDefault: boolean;
  isPrimaryKey: boolean;
};
export type TableKnowledge = { columns: SupabaseColumn[]; knowsPrimaryKey: boolean } | { reason: string };
export type ColumnLookup = () => Promise<TableKnowledge>;
type SchemaAnswer = { response: Response; text: string };
type SchemaParams = { auth: SupabaseCredentials; schema?: string };
type TableParams = SchemaParams & { table: string };
type FunctionParams = SchemaParams & { name: string; args?: Record<string, string> };
