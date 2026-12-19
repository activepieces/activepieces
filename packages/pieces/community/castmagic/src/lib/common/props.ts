import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from './client';

export const castmagicProps = {
  space: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: castmagicAuth,
      displayName: 'Space',
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/spaces',
          listKey: 'spaces',
          emptyText: 'No spaces found.',
          toOption: (space) => labelled({ id: space['id'], label: space['name'] }),
        }),
    }),
  recording: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: castmagicAuth,
      displayName: 'Recording',
      description: `${description} Lists the 100 newest recordings; to reach any other, map a Recording ID from an earlier step.`,
      required: true,
      refreshers: ['spaceId'],
      options: async ({ auth, spaceId }) => recordingOptions({ apiKey: auth?.secret_text, spaceId }),
    }),
  recordings: ({ description }: { description: string }) =>
    Property.MultiSelectDropdown({
      auth: castmagicAuth,
      displayName: 'Recordings',
      description: `${description} Lists the 100 newest recordings; to reach any other, map a list of Recording IDs from an earlier step.`,
      required: true,
      refreshers: ['spaceId'],
      options: async ({ auth, spaceId }) => recordingOptions({ apiKey: auth?.secret_text, spaceId }),
    }),
  prompt: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: castmagicAuth,
      displayName: 'Saved Prompt',
      description,
      required: false,
      refreshers: ['spaceId'],
      options: async ({ auth, spaceId }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/prompts',
          query: { space_id: castmagicApi.text(spaceId) },
          listKey: 'prompts',
          emptyText: 'This space has no saved prompts. Write the prompt text instead.',
          toOption: (prompt) =>
            labelled({
              id: prompt['id'],
              label: [castmagicApi.text(prompt['name']), prompt['disabled'] === true ? '(disabled)' : undefined]
                .filter((part) => part !== undefined)
                .join(' '),
            }),
        }),
    }),
  language: ({ description }: { description: string }) =>
    Property.StaticDropdown({
      displayName: 'Language',
      description,
      required: false,
      options: { options: LANGUAGES.map(([value, label]) => ({ label, value })) },
    }),
};

function recordingOptions({ apiKey, spaceId }: { apiKey: string | undefined; spaceId: unknown }) {
  return loadOptions({
    apiKey,
    path: '/recordings',
    query: { limit: '100', space_id: castmagicApi.text(spaceId) },
    listKey: 'recordings',
    emptyText: 'No recordings found. Import or upload one first.',
    toOption: (recording) =>
      labelled({
        id: recording['id'],
        label: `${castmagicApi.text(recording['title']) ?? 'Untitled'}${
          typeof recording['created_at'] === 'string' ? ` (${recording['created_at'].slice(0, 10)})` : ''
        }`,
      }),
  });
}

async function loadOptions({
  apiKey,
  path,
  query,
  listKey,
  emptyText,
  toOption,
}: {
  apiKey: string | undefined;
  path: string;
  query?: Record<string, string | undefined>;
  listKey: string;
  emptyText: string;
  toOption: (item: Record<string, unknown>) => { label: string; value: string }[];
}) {
  if (apiKey === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your Castmagic account first' };
  }
  try {
    const body = await castmagicApi.call({ apiKey, method: HttpMethod.GET, path, query });
    const options = castmagicApi.records(castmagicApi.isRecord(body) ? body[listKey] : undefined).flatMap(toOption);
    return options.length === 0 ? { options, disabled: true, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder: error instanceof Error ? error.message : 'Castmagic could not be reached.',
    };
  }
}

function labelled({ id, label }: { id: unknown; label: unknown }): { label: string; value: string }[] {
  const value = castmagicApi.text(id);
  return value === undefined ? [] : [{ label: castmagicApi.text(label) ?? value, value }];
}

const LANGUAGES = [
  ['en', 'English'],
  ['de', 'German'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['hi', 'Hindi'],
  ['id', 'Indonesian'],
  ['it', 'Italian'],
  ['ja', 'Japanese'],
  ['ko', 'Korean'],
  ['nl', 'Dutch'],
  ['no', 'Norwegian'],
  ['pl', 'Polish'],
  ['pt', 'Portuguese'],
  ['ru', 'Russian'],
  ['sv', 'Swedish'],
  ['tr', 'Turkish'],
  ['uk', 'Ukrainian'],
  ['zh', 'Mandarin (Simplified)'],
] as const;
