import crypto from 'crypto';
import { DEDUPE_KEY_PROPERTY, OutputSchema, Store } from '@activepieces/pieces-framework';
import { extractaHelpers } from './client';

function readSignature(headers: Record<string, string>): string | undefined {
  const entry = Object.entries(headers).find(([name]) => name.toLowerCase() === 'x-webhook-signature');
  return entry ? extractaHelpers.readText(entry[1]) : undefined;
}

function verifySignature({ webhookSecret, signature, result }: { webhookSecret: string | undefined; signature: string | undefined; result: unknown }): boolean {
  const secret = extractaHelpers.readText(webhookSecret)?.replace(/^E_AI_K_/, '');
  if (!secret || !signature || result === undefined) {
    return false;
  }
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(JSON.stringify(result)).digest('base64'));
  const received = Buffer.from(signature);
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

async function handleEvent({ webhookSecret, headers, body, event, store }: HandleEventParams): Promise<unknown[]> {
  if (!extractaHelpers.isRecord(body) || body['event'] !== event || body['result'] === undefined) {
    return [];
  }
  if (!verifySignature({ webhookSecret, signature: readSignature(headers), result: body['result'] })) {
    console.warn('Extracta.ai delivery ignored: the signature does not match the Webhook Secret Key.');
    return [];
  }
  const result = body['result'];
  if (!Array.isArray(result)) {
    return [result];
  }
  const now = Date.now();
  const stored = await store.get<unknown>(SEEN_STORE_KEY);
  const seen = (Array.isArray(stored) ? stored : []).filter(isSeenEntry).filter((entry) => now - entry.at < SEEN_WINDOW_MS);
  const seenKeys = new Set(seen.map((entry) => entry.key));
  const fresh = result.filter((entry) => {
    const key = deliveryKey({ entry, event });
    return key === undefined || !seenKeys.has(key);
  });
  if (fresh.length === 0) {
    return [];
  }
  const marked = fresh.map((entry) => deliveryKey({ entry, event })).filter((key): key is string => key !== undefined);
  const next = [...seen, ...marked.map((key) => ({ key, at: now }))].slice(-SEEN_MAX_ENTRIES);
  await store.put(SEEN_STORE_KEY, next);
  return fresh.map((entry) => {
    const key = deliveryKey({ entry, event });
    return key !== undefined && extractaHelpers.isRecord(entry) ? { ...entry, [DEDUPE_KEY_PROPERTY]: key } : entry;
  });
}

function deliveryKey({ entry, event }: { entry: unknown; event: string }): string | undefined {
  if (!extractaHelpers.isRecord(entry)) {
    return undefined;
  }
  const fileId = extractaHelpers.readText(entry['fileId']);
  if (fileId === undefined) {
    return undefined;
  }
  const part = (name: string) => extractaHelpers.readText(entry[name]) ?? '';
  return [event, part('extractionId'), part('batchId'), fileId, part('status')].join(':');
}

function isSeenEntry(value: unknown): value is { key: string; at: number } {
  return extractaHelpers.isRecord(value) && typeof value['key'] === 'string' && typeof value['at'] === 'number';
}

const WEBHOOK_INSTRUCTIONS = (event: string) => `
To use this trigger, set up a webhook endpoint in your Extracta.ai account. Extracta.ai sends every event to one endpoint per account, and this trigger keeps only the **'${event}'** event.

1. **Login** to your Extracta.ai dashboard.
2. Open the **API** section from the side menu.
3. Scroll down to **Webhook Settings**.
4. Click **"Create a new webhook"** (or edit the existing one).
5. Paste this URL into the **Endpoint URL** field:
   \`\`\`text
   {{webhookUrl}}
   \`\`\`
6. Click **Save**.

Copy the webhook secret key shown in **API → Webhook Settings** into the **Webhook Secret Key** field below. Every delivery is verified with the \`x-webhook-signature\` header and that secret; unsigned, wrongly signed, or unverifiable deliveries are ignored. Each file in a delivery starts its own run, and a repeated delivery of the same file is skipped.
`;

const webhookResultSchema: OutputSchema = {
  fields: [
    { key: 'extractionId', label: 'Extraction ID' },
    { key: 'batchId', label: 'Batch ID' },
    { key: 'fileId', label: 'File ID' },
    { key: 'fileName', label: 'File Name' },
    { key: 'status', label: 'Status' },
    { key: 'result', label: 'Result', dynamicKey: true },
    { key: 'error', label: 'Error' },
    { key: 'errorMessage', label: 'Error Message' },
    {
      key: 'documentInfo',
      label: 'Document Info',
      children: [
        { key: 'totalPages', label: 'Total Pages', format: 'number' },
        {
          key: 'pages',
          label: 'Pages',
          labelKey: 'pageNumber',
          listItems: [
            { key: 'pageNumber', label: 'Page Number', format: 'number' },
            { key: 'width', label: 'Width', format: 'number' },
            { key: 'height', label: 'Height', format: 'number' },
            { key: 'unit', label: 'Unit' },
          ],
        },
      ],
    },
    { key: 'url', label: 'File URL', format: 'url' },
  ],
  itemLabel: '{fileName}',
};

export const extractaWebhook = { readSignature, verifySignature, handleEvent, instructions: WEBHOOK_INSTRUCTIONS };

export { webhookResultSchema };

const SEEN_STORE_KEY = 'extracta_seen_deliveries';
const SEEN_WINDOW_MS = 15 * 60 * 1000;
const SEEN_MAX_ENTRIES = 500;

type HandleEventParams = {
  store: Store;
  webhookSecret: string | undefined;
  headers: Record<string, string>;
  body: unknown;
  event: string;
};
