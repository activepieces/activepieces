import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';
import { happyScribeProps } from '../common/props';
import { happyScribeRows } from '../common/rows';

export const findTranscriptionsAction = createAction({
  auth: happyScribeAuth,
  name: 'find_transcriptions',
  displayName: 'Find Transcriptions',
  description: 'List the transcriptions of an organization, newest first, optionally by folder or tags',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists transcriptions of one organization newest first, optionally only those in a folder (subfolders included) or carrying at least one of the given tags, up to Maximum Results (1,000 at most). Returns details such as name, state and language, not the transcript text; use Export Transcription for the text. There is no search by name. Safe to repeat.',
    idempotent: true,
  },
  props: {
    organizationId: happyScribeProps.organization({ description: 'The organization (workspace) whose transcriptions to list.' }),
    folderId: Property.ShortText({
      displayName: 'Folder ID',
      description:
        'Only list transcriptions in this folder or its subfolders. Open the folder in HappyScribe and copy the number at the end of the address. Leave empty for every folder.',
      required: false,
    }),
    tags: happyScribeProps.tags({ description: 'Only list transcriptions that carry at least one of these tags, one per line. Leave empty for all.' }),
    limit: Property.Number({
      displayName: 'Maximum Results',
      description: 'How many transcriptions to return at most, up to 1,000.',
      required: false,
      defaultValue: 25,
    }),
  },
  async run({ auth, propsValue }) {
    const tags = happyScribeApi.strings(propsValue.tags);
    const wanted = tags.map((tag) => tag.toLowerCase());
    const rows = await happyScribeApi.list({
      apiKey: auth.secret_text,
      path: '/transcriptions',
      query: {
        organization_id: happyScribeApi.text(propsValue.organizationId),
        folder_id: happyScribeApi.text(propsValue.folderId),
        tags: tags.length === 0 ? undefined : tags,
      },
      limit: Math.min(Math.max(Math.floor(propsValue.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT),
      keep: tags.length === 0 ? undefined : (row) => happyScribeApi.strings(row['tags']).some((tag) => wanted.includes(tag.toLowerCase())),
    });
    return rows.map(happyScribeRows.transcription);
  },
});

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 1000;
