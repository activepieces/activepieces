import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { supabaseClient } from './common/client';
import { supabaseSchema } from './common/schema';

const markdown = `
## Supabase Connection Setup

### 1. Get Your Project URL
- Go to your [Supabase Dashboard](https://supabase.com/dashboard)
- Select your project
- Go to **Settings** → **API**
- Copy the **Project URL** (format: \`https://your-project-ref.supabase.co\`)

### 2. Get Your API Key
- Go to **Settings** → **API Keys**
- Copy a **secret key** (starts with \`sb_secret_\`), or the **Service Role Key** from the legacy keys

These keys can list your tables and read every row, because they bypass Row Level Security (RLS). Keep them secret.

A publishable key or the Anonymous Key also connects, but it cannot list tables and columns, and it reads only the rows that your RLS policies allow.
`;

export const supabaseAuth = PieceAuth.CustomAuth({
  required: true,
  description: markdown,
  props: {
    url: Property.ShortText({
      displayName: 'Project URL',
      description: 'Your Supabase project URL (e.g., https://your-project-ref.supabase.co)',
      required: true,
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'A secret key (sb_secret_...) or the Service Role Key.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      const { url, apiKey } = auth;
      
      try {
        const parsedUrl = new URL(url);
        if (!parsedUrl.hostname.endsWith('.supabase.co')) {
          return {
            valid: false,
            error: 'URL must be a valid Supabase project URL (e.g., https://your-project-ref.supabase.co)'
          };
        }
        if (parsedUrl.protocol !== 'https:') {
          return {
            valid: false,
            error: 'URL must use HTTPS protocol'
          };
        }
      } catch {
        return {
          valid: false,
          error: 'Please enter a valid URL'
        };
      }
      
      if (!KEY_PREFIXES.some((prefix) => apiKey.trim().startsWith(prefix))) {
        return {
          valid: false,
          error: 'Invalid API key format. Use a secret key (sb_secret_...) or the Service Role Key from your Supabase project settings'
        };
      }

      const headers = supabaseClient.headers({ apiKey });

      try {
        const root = await request({ url: new URL('/rest/v1/', url), headers });
        if (root.response.ok) {
          return { valid: true };
        }

        const reason = supabaseSchema.failureReason(root);
        const isRefused = root.response.status === 401 || root.response.status === 403;
        if (isRefused && (/schema is forbidden/i.test(reason) || (await canReachTables({ url, headers })))) {
          return { valid: true };
        }
        return {
          valid: false,
          error: supabaseClient.redact({
            text: `Supabase refused the connection (${root.response.status}): ${reason}. Please verify your URL and API key.`,
            apiKey,
          }),
        };

      } catch (networkError) {
        return {
          valid: false,
          error: `Network error: ${networkError instanceof Error ? supabaseClient.redact({ text: networkError.message, apiKey }) : 'Could not connect to Supabase'}. Please check your URL.`
        };
      }
      
    } catch (error) {
      return {
        valid: false,
        error: `Failed to connect to Supabase: ${error instanceof Error ? error.message : 'Unknown error'}. Please check your URL and API key.`
      };
    }
  }
});

async function canReachTables({ url, headers }: { url: string; headers: Record<string, string> }): Promise<boolean> {
  const { response, text } = await request({ url: new URL(`/rest/v1/${PROBE_TABLE}?limit=1`, url), headers });
  const { code } = supabaseSchema.parseObject(text);
  return response.ok || (typeof code === 'string' && /^(PGRST2\d\d|42P01|42501)$/.test(code));
}

async function request({ url, headers }: { url: URL; headers: Record<string, string> }) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  return { response, text: await response.text() };
}

const PROBE_TABLE = 'activepieces_connection_check';
const KEY_PREFIXES = ['eyJ', 'sb_secret_', 'sb_publishable_'];
