import { createClient } from '@supabase/supabase-js';

export const supabaseClient = {
  create({ auth, schema }: CreateParams) {
    const apiKey = readKey(auth.apiKey);
    return createClient(auth.url, apiKey, {
      db: { schema: schema || DEFAULT_SCHEMA },
      global: { fetch: isOpaqueKey(apiKey) ? fetchWithoutBearer : undefined },
    });
  },
  headers({ apiKey }: { apiKey: string }): Record<string, string> {
    const key = readKey(apiKey);
    return isOpaqueKey(key) ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
  },
  redact({ text, apiKey }: { text: string; apiKey: string }): string {
    const key = apiKey.trim();
    return key === '' ? text : text.split(key).join('[API key]');
  },
};

function readKey(apiKey: string): string {
  const key = apiKey.trim();
  if (/[^\x21-\x7e]/.test(key)) {
    throw new Error('The API key contains a space, a line break or another character that keys never have. Copy it again from Supabase.');
  }
  return key;
}

function isOpaqueKey(apiKey: string): boolean {
  return apiKey.startsWith('sb_');
}

const fetchWithoutBearer: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  if (headers.get('Authorization')?.startsWith('Bearer sb_')) {
    headers.delete('Authorization');
  }
  return fetch(input, { ...init, headers });
};

export const DEFAULT_SCHEMA = 'public';

export type SupabaseCredentials = { url: string; apiKey: string };
type CreateParams = { auth: SupabaseCredentials; schema?: string };
