import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from './client';

export const reapProps = {
  sourceUrl: ({ displayName, description }: { displayName: string; description: string }) =>
    Property.ShortText({ displayName, description: `${description} Leave empty when you fill in Upload ID.`, required: false }),
  uploadId: () =>
    Property.ShortText({
      displayName: 'Upload ID',
      description: 'For a video file instead of a link: add an Upload Video step before this one and map its Upload ID here.',
      required: false,
    }),
  captionsPreset: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: reapAuth,
      displayName: 'Caption Style',
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/get-all-presets',
          query: { pageSize: '100' },
          key: 'presets',
          emptyText: 'No caption styles found.',
          toOption: (preset) => labelled({ id: preset['id'], label: preset['name'] }),
        }),
    }),
  language: () =>
    Property.Dropdown({
      auth: reapAuth,
      displayName: 'Spoken Language',
      description: 'The language spoken in the video. Leave empty and Reap detects it.',
      required: false,
      refreshers: [],
      options: async ({ auth }) =>
        languageOptions({ apiKey: auth?.secret_text, path: '/get-translation-languages', key: 'sourceLanguages' }),
    }),
  translationLanguage: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: reapAuth,
      displayName: 'Translate To',
      description,
      required: false,
      advanced: true,
      refreshers: [],
      options: async ({ auth }) =>
        languageOptions({ apiKey: auth?.secret_text, path: '/get-translation-languages', key: 'targetLanguages' }),
    }),
  dubbingLanguage: ({ displayName, description, key }: { displayName: string; description: string; key: 'sourceLanguages' | 'targetLanguages' }) =>
    Property.Dropdown({
      auth: reapAuth,
      displayName,
      description,
      required: true,
      refreshers: [],
      options: async ({ auth }) => languageOptions({ apiKey: auth?.secret_text, path: '/get-dubbing-languages', key }),
    }),
  transcriptionScript: () =>
    Property.StaticDropdown({
      displayName: 'Script',
      description: 'Native keeps the writing system of the language. Roman writes it in Latin letters. Leave empty for native.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Native', value: 'native' },
          { label: 'Roman (Latin letters)', value: 'roman' },
        ],
      },
    }),
  genre: () =>
    Property.StaticDropdown({
      displayName: 'Video Type',
      description: 'What the video mostly shows, so Reap frames it well. Leave empty for people talking.',
      required: false,
      options: {
        options: [
          { label: 'People talking', value: 'talking' },
          { label: 'Screen share', value: 'screenshare' },
          { label: 'Gaming', value: 'gaming' },
        ],
      },
    }),
  resolution: ({ description }: { description: string }) =>
    Property.StaticDropdown({
      displayName: 'Resolution',
      description,
      required: false,
      options: {
        options: [
          { label: '720p', value: 720 },
          { label: '1080p', value: 1080 },
          { label: '1440p', value: 1440 },
          { label: '4K (2160p)', value: 2160 },
        ],
      },
    }),
  selectedStart: () =>
    Property.Number({
      displayName: 'Start At (seconds)',
      description: 'Use only the part of the video from this second on. Leave empty to start at the beginning.',
      required: false,
      advanced: true,
    }),
  selectedEnd: () =>
    Property.Number({
      displayName: 'End At (seconds)',
      description: 'Use only the part of the video up to this second. Leave empty to go to the end.',
      required: false,
      advanced: true,
    }),
  project: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: reapAuth,
      displayName: 'Project',
      description: `${description} Lists the 100 newest projects; map a Project ID from an earlier step to reach any other.`,
      required: true,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/get-all-projects',
          query: { pageSize: '100' },
          key: 'projects',
          emptyText: 'No projects found. Create one in Reap or with a Create Clips step first.',
          toOption: (project) => {
            const details = [project['projectType'], project['status']].filter((part) => typeof part === 'string').join(', ');
            return labelled({
              id: project['id'],
              label: `${reapApi.text(project['title']) ?? 'Untitled'}${details.length > 0 ? ` (${details})` : ''}`,
            });
          },
        }),
    }),
  clip: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: reapAuth,
      displayName: 'Clip',
      description: `${description} Lists the clips of the chosen project; you can also map a Clip ID from an earlier step.`,
      required: true,
      refreshers: ['projectId'],
      options: async ({ auth, projectId }) =>
        reapApi.text(projectId) === undefined
          ? { options: [], disabled: true, placeholder: 'Please select a project first' }
          : loadOptions({
              apiKey: auth?.secret_text,
              path: '/get-project-clips',
              query: { projectId: reapApi.text(projectId), pageSize: '100' },
              key: 'clips',
              emptyText: 'This project has no clips yet. Clips appear when the project is completed.',
              toOption: (clip) =>
                labelled({
                  id: clip['id'],
                  label: `${reapApi.text(clip['title']) ?? 'Untitled clip'}${typeof clip['duration'] === 'number' ? ` (${Math.round(clip['duration'])}s)` : ''}`,
                }),
            }),
    }),
  integrations: () =>
    Property.MultiSelectDropdown({
      auth: reapAuth,
      displayName: 'Social Accounts',
      description: 'The connected accounts to post to. Connect your YouTube, Instagram, TikTok, LinkedIn or X account in the Reap dashboard first.',
      required: true,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/get-integrations',
          query: {},
          key: 'integrations',
          emptyText: 'Connect a social account in Reap first.',
          toOption: (account) =>
            labelled({
              id: account['id'],
              label: [reapApi.text(account['name']) ?? reapApi.text(account['username']), reapApi.text(account['platform'])]
                .filter((part) => part !== undefined)
                .join(' · '),
            }),
        }),
    }),
  postText: () => ({
    title: Property.ShortText({
      displayName: 'Title',
      description: "The title of the post. Leave empty to use the clip's own title.",
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'The text that goes with the post.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Up to 10 tags, without the # sign.',
      required: false,
    }),
    platformSettings: Property.Json({
      displayName: 'Platform Settings',
      description:
        'Settings for single networks, for example {"youtube": {"privacy": "unlisted", "madeForKids": false}, "tiktok": {"privacy": "public", "disableComments": false}, "instagram": {"shareToFeed": true}, "linkedin": {"privacy": "connections"}}. Leave empty to post publicly with the defaults of Reap.',
      required: false,
      advanced: true,
    }),
  }),
};

function languageOptions({ apiKey, path, key }: { apiKey: string | undefined; path: string; key: string }) {
  return loadOptions({
    apiKey,
    path,
    query: {},
    key,
    emptyText: 'No languages found.',
    toOption: (language) =>
      labelled({
        id: language['code'],
        label: `${reapApi.text(language['displayName']) ?? reapApi.text(language['name']) ?? ''} (${String(language['code'])})`.trim(),
      }),
  });
}

async function loadOptions({
  apiKey,
  path,
  query,
  key,
  emptyText,
  toOption,
}: {
  apiKey: string | undefined;
  path: string;
  query: Record<string, string | undefined>;
  key: string;
  emptyText: string;
  toOption: (item: Record<string, unknown>) => { label: string; value: string }[];
}) {
  if (apiKey === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your Reap account first' };
  }
  try {
    const body = await reapApi.call({ apiKey, method: HttpMethod.GET, path, query });
    const options = reapApi.records(body[key]).flatMap(toOption);
    return options.length === 0 ? { options, disabled: false, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return { options: [], disabled: true, placeholder: error instanceof Error ? error.message : 'Reap could not be reached.' };
  }
}

function labelled({ id, label }: { id: unknown; label: unknown }): { label: string; value: string }[] {
  const value = reapApi.text(id);
  return value === undefined ? [] : [{ label: reapApi.text(label) ?? value, value }];
}
