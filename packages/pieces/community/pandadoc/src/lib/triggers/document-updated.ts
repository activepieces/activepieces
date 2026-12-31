import { createTrigger, MarkdownVariant, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { folderFilterDropdown, templateFilterDropdown } from '../common/dynamic-dropdowns';
import { pandadocSchemas } from '../common/schemas';
import { pandadocWebhook } from '../common/webhook';
import { pandadocSampleEvent } from './sample-data';

export const documentUpdated = createTrigger({
  auth: pandadocAuth,
  name: 'documentUpdated',
  classification: 'READ',
  displayName: 'Document Updated',
  description: 'Triggers when a sent document is moved back to draft so it can be edited.',
  aiMetadata: {
    description:
      'Fires when PandaDoc reports a document_updated event, which happens when a sent document is returned to draft for editing. Optionally limited to documents from specific templates or in specific folders. Delivers the document with recipients, fields and metadata.',
  },
  props: {
    update_note: Property.MarkDown({
      value: 'Runs when a sent document goes back to draft, not on every edit.',
      variant: MarkdownVariant.INFO,
    }),
    template_filter: templateFilterDropdown,
    folder_filter: folderFilterDropdown,
    update_type_filter: Property.StaticMultiSelectDropdown({
      displayName: 'Unused Update Type Filter',
      description: 'Ignored: PandaDoc does not say what changed. Leave it empty.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Content Changes', value: 'content' },
          { label: 'Recipient Changes', value: 'recipients' },
          { label: 'Settings Changes', value: 'settings' },
          { label: 'Status Changes', value: 'status' },
          { label: 'Field Changes', value: 'fields' },
          { label: 'Name Changes', value: 'name' },
          { label: 'Metadata Changes', value: 'metadata' },
        ],
      },
    }),
  },
  propertyGroups: [{ key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['update_note', 'template_filter', 'folder_filter'] }],
  sampleData: { ...pandadocSampleEvent, event: 'document_updated', status: 'document.draft', date_completed: null },
  outputSchema: pandadocSchemas['webhookEvent'],
  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    await pandadocWebhook.subscribe({
      apiKey: context.auth.secret_text,
      webhookUrl: context.webhookUrl,
      name: 'Document Updated',
      events: EVENTS,
      store: context.store,
      storeKey: STORE_KEY,
    });
  },
  async onDisable(context) {
    await pandadocWebhook.unsubscribe({ apiKey: context.auth.secret_text, store: context.store, storeKey: STORE_KEY });
  },
  async run(context) {
    return pandadocWebhook.receive({
      payload: context.payload,
      store: context.store,
      storeKey: STORE_KEY,
      events: EVENTS,
      select: (items) =>
        pandadocWebhook.filterItems({
          apiKey: context.auth.secret_text,
          items,
          templateIds: context.propsValue.template_filter,
          folderIds: context.propsValue.folder_filter,
        }),
    });
  },
});

const EVENTS = ['document_updated'];
const STORE_KEY = 'pandadoc_document_updated_webhook';
