import crypto from 'crypto';
import { OutputSchema } from '@activepieces/pieces-framework';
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

function handleEvent({ webhookSecret, headers, body, event }: HandleEventParams): unknown[] {
  if (!extractaHelpers.isRecord(body) || body['event'] !== event || body['result'] === undefined) {
    return [];
  }
  if (!verifySignature({ webhookSecret, signature: readSignature(headers), result: body['result'] })) {
    console.warn('Extracta.ai delivery ignored: the signature does not match the Webhook Secret Key.');
    return [];
  }
  return [body['result']];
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

Copy the webhook secret key shown in **API → Webhook Settings** into the **Webhook Secret Key** field below. Every delivery is verified with the \`x-webhook-signature\` header and that secret; unsigned, wrongly signed, or unverifiable deliveries are ignored. Each run receives the whole \`result\` list of the delivery (one entry per file).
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

type HandleEventParams = {
  webhookSecret: string | undefined;
  headers: Record<string, string>;
  body: unknown;
  event: string;
};
