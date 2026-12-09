import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty, createTrigger, Property, StaticPropsValue, TriggerStrategy } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

const props = {
  organizationId: happyScribeProps.organization({ description: 'Only trigger for transcriptions of this organization (workspace).' }),
  folderId: Property.ShortText({
    displayName: 'Folder ID',
    description:
      'Only trigger for transcriptions in this folder or its subfolders. Open the folder in HappyScribe and copy the number at the end of the address. Leave empty for every folder.',
    required: false,
  }),
};

const polling: Polling<AppConnectionValueForAuthProperty<typeof happyScribeAuth>, StaticPropsValue<typeof props>> = {
  strategy: DedupeStrategy.LAST_ITEM,
  items: async ({ auth, propsValue }) => {
    const rows = await happyScribeApi.list({
      apiKey: auth.secret_text,
      path: '/transcriptions',
      query: { organization_id: happyScribeApi.text(propsValue.organizationId), folder_id: happyScribeApi.text(propsValue.folderId) },
      limit: PAGE_SIZE,
    });
    return rows.map(happyScribeRows.transcription).map((row) => ({ id: row['id'], data: row }));
  },
};

export const newTranscriptionTrigger = createTrigger({
  auth: happyScribeAuth,
  name: 'new_transcription',
  classification: 'READ',
  displayName: 'New Transcription',
  description: 'Triggers when a file is added to HappyScribe, by upload, order, translation or the notetaker',
  aiMetadata: {
    description:
      'Fires for each transcription added to an organization, in any state, checked every few minutes. The file is new, so it is usually still being transcribed; to act on the finished text use Transcription Completed instead.',
  },
  type: TriggerStrategy.POLLING,
  props,
  sampleData: happyScribeRows.transcription({
    id: '0000000000000000000000000000000000000001',
    name: 'interview1.mov',
    folder: { id: 521, name: 'Marketing interviews' },
    created_at: '2026-07-20T14:31:29.799+00:00',
    updated_at: '2026-07-20T14:31:38.495+00:00',
    state: 'ingesting',
    sharing_enabled: false,
    language: 'en-GB',
    tags: ['To do'],
  }),
  async test(context) {
    return pollingHelper.test(polling, context);
  },
  async onEnable(context) {
    await pollingHelper.onEnable(polling, context);
  },
  async onDisable(context) {
    await pollingHelper.onDisable(polling, context);
  },
  async run(context) {
    return pollingHelper.poll(polling, context);
  },
});

const PAGE_SIZE = 100;
