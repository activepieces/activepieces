import { createTrigger, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { extractaAiAuth } from '../common/auth';
import { extractaWebhook, webhookResultSchema } from '../common/webhook';

export const extractionFailed = createTrigger({
  auth: extractaAiAuth,
  name: 'extraction_failed',
  displayName: 'Extraction Failed',
  description: 'Triggers when a document extraction fails.',
  aiMetadata: {
    description: 'Fires once for each file Extracta.ai failed to process, emitting that file (extraction, batch and file IDs, file name, status, result, file URL). A repeated delivery of the same file is skipped. Only signed extraction.failed deliveries are accepted.',
  },
  props: {
    webhookInstructions: Property.MarkDown({
      value: extractaWebhook.instructions('extraction.failed'),
    }),
    webhookSecret: Property.ShortText({
      displayName: 'Webhook Secret Key',
      description: 'The webhook secret key from the Extracta.ai dashboard (API → Webhook Settings). Every delivery is checked against it; deliveries that do not match are ignored.',
      required: true,
    }),
  },
  outputSchema: webhookResultSchema,
  sampleData: {
    extractionId: 'extraction_123',
    batchId: 'batch_456',
    fileId: 'file_789',
    fileName: 'document.pdf',
    status: 'failed',
    error: 'Processing error occurred',
    url: 'https://example.com/file.pdf',
  },
  type: TriggerStrategy.WEBHOOK,
  async onEnable() {
    return;
  },
  async onDisable() {
    return;
  },
  async run(context) {
    return extractaWebhook.handleEvent({
      store: context.store,
      webhookSecret: context.propsValue.webhookSecret,
      headers: context.payload.headers,
      body: context.payload.body,
      event: 'extraction.failed',
    });
  },
});
