import { createTrigger, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const transcriptionCompletedTrigger = createTrigger({
  auth: happyScribeAuth,
  name: 'transcription_completed',
  classification: 'READ',
  displayName: 'Transcription Completed',
  description: 'Triggers when a transcription is finished and ready to export',
  aiMetadata: {
    description:
      'Fires once for each transcription that reaches the state "automatic_done", checked every few minutes among the 100 newest files of the organization. Covers uploads, orders, translations and notetaker recordings. The row holds the details, not the text: give its ID to Export Transcription to read the transcript. For notetaker meetings the Meeting triggers are instant and carry the transcript.',
  },
  type: TriggerStrategy.POLLING,
  props: {
    organizationId: happyScribeProps.organization({ description: 'Only trigger for transcriptions of this organization (workspace).' }),
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      description:
        'Only trigger for transcriptions in this folder or its subfolders. Open the folder in HappyScribe and copy the number at the end of the address. Leave empty for every folder.',
      required: false,
    }),
  },
  sampleData: happyScribeRows.transcription({
    id: '0000000000000000000000000000000000000001',
    name: 'interview1.mov',
    folder: { id: 521, name: 'Marketing interviews' },
    created_at: '2026-07-20T14:31:29.799+00:00',
    updated_at: '2026-07-20T14:33:38.495+00:00',
    state: 'automatic_done',
    sharing_enabled: false,
    language: 'en-GB',
    audio_length_in_seconds: 42,
    tags: ['To do'],
  }),
  async onEnable(context) {
    if (context.isRepublish === true && Array.isArray(await context.store.get<unknown>(SEEN_KEY))) {
      return;
    }
    const rows = await finished({ apiKey: context.auth.secret_text, propsValue: context.propsValue });
    await context.store.put(SEEN_KEY, ids(rows));
  },
  async onDisable(context) {
    if (context.isRepublish !== true) {
      await context.store.delete(SEEN_KEY);
    }
  },
  async run(context) {
    const rows = await finished({ apiKey: context.auth.secret_text, propsValue: context.propsValue });
    const stored = await context.store.get<unknown>(SEEN_KEY);
    const seen = happyScribeApi.strings(stored);
    await context.store.put(SEEN_KEY, [...new Set([...ids(rows), ...seen])].slice(0, SEEN_LIMIT));
    return Array.isArray(stored) ? rows.filter((row) => !seen.includes(String(row['id']))) : [];
  },
  async test(context) {
    const rows = await finished({ apiKey: context.auth.secret_text, propsValue: context.propsValue });
    return rows.slice(0, TEST_ITEMS);
  },
});

async function finished({
  apiKey,
  propsValue,
}: {
  apiKey: string;
  propsValue: { organizationId?: unknown; folderId?: unknown };
}): Promise<Record<string, unknown>[]> {
  const rows = await happyScribeApi.list({
    apiKey,
    path: '/transcriptions',
    query: { organization_id: happyScribeApi.text(propsValue.organizationId), folder_id: happyScribeApi.text(propsValue.folderId) },
    limit: PAGE_SIZE,
  });
  return rows.map(happyScribeRows.transcription).filter((row) => row['state'] === FINISHED_STATE);
}

function ids(rows: Record<string, unknown>[]): string[] {
  return rows.flatMap((row) => happyScribeApi.text(row['id']) ?? []);
}

const SEEN_KEY = 'happy_scribe_finished_transcriptions';
const SEEN_LIMIT = 500;
const PAGE_SIZE = 100;
const TEST_ITEMS = 5;
const FINISHED_STATE = 'automatic_done';
