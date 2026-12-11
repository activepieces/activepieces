import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from './client';
import { happyScribeLanguages } from './languages';

export const happyScribeProps = {
  organization: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: happyScribeAuth,
      displayName: 'Organization',
      description: `${description} Leave empty when your API key belongs to one organization only; that one is used.`,
      required: false,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.secret_text,
          path: '/organizations',
          listKey: 'organizations',
          emptyText: 'No organizations found for this API key.',
          toOption: (organization) => labelled({ id: organization['id'], label: organization['name'] }),
        }),
    }),
  transcription: ({ displayName, description }: { displayName?: string; description: string }) =>
    Property.Dropdown({
      auth: happyScribeAuth,
      displayName: displayName ?? 'Transcription',
      description: `${description} Lists the 100 newest files of the organization; to reach any other, map a Transcription ID from an earlier step.`,
      required: true,
      refreshers: ['organizationId'],
      options: async ({ auth, organizationId }) => transcriptionOptions({ apiKey: auth?.secret_text, organizationId }),
    }),
  transcriptions: ({ description }: { description: string }) =>
    Property.MultiSelectDropdown({
      auth: happyScribeAuth,
      displayName: 'Transcriptions',
      description: `${description} Lists the 100 newest files of the organization; to reach any other, map a list of Transcription IDs from an earlier step.`,
      required: true,
      refreshers: ['organizationId'],
      options: async ({ auth, organizationId }) => transcriptionOptions({ apiKey: auth?.secret_text, organizationId }),
    }),
  glossaries: ({ description, advanced }: { description: string; advanced?: boolean }) =>
    Property.MultiSelectDropdown({
      auth: happyScribeAuth,
      displayName: 'Glossaries',
      description,
      advanced,
      required: false,
      refreshers: ['organizationId'],
      options: async ({ auth, organizationId }) =>
        organizationOptions({
          apiKey: auth?.secret_text,
          organizationId,
          path: '/glossaries',
          listKey: 'glossaries',
          emptyText: 'This organization has no glossaries. Create one in HappyScribe first.',
          toOption: (glossary) =>
            labelled({
              id: glossary['id'],
              label: [happyScribeApi.text(glossary['name']), happyScribeApi.text(glossary['source_language'])]
                .filter((part) => part !== undefined)
                .join(' / '),
            }),
        }),
    }),
  styleGuide: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: happyScribeAuth,
      displayName: 'Style Guide',
      description,
      required: false,
      refreshers: ['organizationId'],
      options: async ({ auth, organizationId }) =>
        organizationOptions({
          apiKey: auth?.secret_text,
          organizationId,
          path: '/style_guides',
          listKey: 'style_guides',
          emptyText: 'This organization has no style guides. Create one in HappyScribe first.',
          toOption: (guide) =>
            labelled({
              id: guide['id'],
              label: [happyScribeApi.text(guide['name']), happyScribeApi.text(guide['operation'])].filter((part) => part !== undefined).join(' / '),
            }),
        }),
    }),
  language: ({ displayName, description, required }: { displayName?: string; description: string; required: boolean }) =>
    Property.StaticDropdown({
      displayName: displayName ?? 'Language',
      description,
      required,
      options: {
        options: happyScribeLanguages.SPEECH.map(([value, label, human]) => ({ label: human ? label : `${label} (automatic only)`, value: String(value) })),
      },
    }),
  meetingLanguage: ({ displayName, description, auto, advanced }: { displayName: string; description: string; auto: boolean; advanced: boolean }) =>
    Property.StaticDropdown({
      displayName,
      description,
      advanced,
      required: false,
      options: {
        options: [
          ...(auto ? [{ label: 'Detect automatically', value: 'auto' }] : []),
          ...happyScribeLanguages.SPEECH.map(([value, label]) => ({ label: String(label), value: String(value) })),
        ],
      },
    }),
  targetLanguage: ({ description }: { description: string }) =>
    Property.StaticDropdown({
      displayName: 'Target Language',
      description,
      required: true,
      options: { options: TARGET_LANGUAGE_OPTIONS },
    }),
  targetLanguages: ({ description }: { description: string }) =>
    Property.StaticMultiSelectDropdown({
      displayName: 'Target Languages',
      description,
      required: true,
      options: { options: TARGET_LANGUAGE_OPTIONS },
    }),
  service: ({ description }: { description: string }) =>
    Property.StaticDropdown({
      displayName: 'Service',
      description,
      required: false,
      defaultValue: 'auto',
      options: {
        options: [
          { label: 'Automatic (machine)', value: 'auto' },
          { label: 'Professional (made by people, costs more)', value: 'pro' },
        ],
      },
    }),
  tags: ({ description }: { description: string }) =>
    Property.Array({
      displayName: 'Tags',
      description,
      required: false,
    }),
  exportFormat: () =>
    Property.StaticDropdown({
      displayName: 'Format',
      description: 'The kind of file to make. Text formats come back in Content; Word, PDF, Excel and EBU-STL come back as a file.',
      required: true,
      defaultValue: 'txt',
      options: { options: EXPORT_FORMATS.map(([value, label]) => ({ label, value })) },
    }),
};

function transcriptionOptions({ apiKey, organizationId }: { apiKey: string | undefined; organizationId: unknown }) {
  return loadOptions({
    apiKey,
    path: '/transcriptions',
    query: { organization_id: happyScribeApi.text(organizationId), per_page: '100' },
    listKey: 'results',
    emptyText: 'No transcriptions found in this organization. Create one first.',
    toOption: (transcription) => {
      const created = happyScribeApi.field({ item: transcription, key: 'created_at' });
      return labelled({
        id: transcription['id'],
        label: `${happyScribeApi.text(transcription['name']) ?? 'Untitled'}${typeof created === 'string' ? ` (${created.slice(0, 10)})` : ''}`,
      });
    },
  });
}

async function organizationOptions({
  apiKey,
  organizationId,
  ...rest
}: {
  apiKey: string | undefined;
  organizationId: unknown;
  path: string;
  listKey: string;
  emptyText: string;
  toOption: (item: Record<string, unknown>) => Option[];
}) {
  if (apiKey === undefined) {
    return NOT_CONNECTED;
  }
  try {
    const organization = await happyScribeApi.organizationId({ apiKey, given: organizationId });
    return await loadOptions({ apiKey, query: { organization_id: organization }, ...rest });
  } catch (error) {
    return failed(error);
  }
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
  toOption: (item: Record<string, unknown>) => Option[];
}) {
  if (apiKey === undefined) {
    return NOT_CONNECTED;
  }
  try {
    const body = await happyScribeApi.call({ apiKey, method: HttpMethod.GET, path, query });
    const options = happyScribeApi.records(happyScribeApi.isRecord(body) ? body[listKey] : undefined).flatMap(toOption);
    return options.length === 0 ? { options, disabled: true, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return failed(error);
  }
}

function failed(error: unknown) {
  return { options: [], disabled: true, placeholder: error instanceof Error ? error.message : 'HappyScribe could not be reached.' };
}

function labelled({ id, label }: { id: unknown; label: unknown }): Option[] {
  const value = happyScribeApi.text(id);
  return value === undefined ? [] : [{ label: happyScribeApi.text(label) ?? value, value }];
}

const NOT_CONNECTED = { options: [], disabled: true, placeholder: 'Please connect your HappyScribe account first' };

const TARGET_LANGUAGE_OPTIONS = happyScribeLanguages.TRANSLATION_TARGETS.map(([value, label]) => ({ label: String(label), value: String(value) }));

const EXPORT_FORMATS = [
  ['txt', 'Text Document (.txt)'],
  ['docx', 'Word Document (.docx)'],
  ['pdf', 'PDF Document (.pdf)'],
  ['srt', 'Subtitles (SubRip .srt)'],
  ['vtt', 'Subtitles (WebVTT .vtt)'],
  ['stl', 'Subtitles (EBU-STL .stl)'],
  ['avid', 'Avid Markers (.txt)'],
  ['avid_script', 'Avid ScriptSync (Beta) (.txt)'],
  ['avid_ds_subtitles', 'Avid DS Subtitles (.txt)'],
  ['avid_edl', 'Avid Edit Decision List (.edl)'],
  ['facebook_srt', 'Facebook Subtitles (.srt)'],
  ['html', 'Interactive Transcript (.html)'],
  ['premiere', 'Premiere Pro (Beta) (.xml)'],
  ['maxqda', 'Maxqda (.txt)'],
  ['json', 'JSON (.json)'],
  ['fcp', 'Final Cut Pro (.fcpxml)'],
  ['edl', 'DaVinci Resolve Markers (.edl)'],
  ['csv', 'Excel (.csv)'],
  ['xlsx', 'Excel (.xlsx)'],
  ['mp3', 'Source audio (.mp3), link only'],
  ['mp4', 'Source video (.mp4), link only'],
] as const;

type Option = { label: string; value: string };
