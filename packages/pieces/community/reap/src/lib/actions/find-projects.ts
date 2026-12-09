import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';

export const findProjectsAction = createAction({
  auth: reapAuth,
  name: 'find_projects',
  displayName: 'Find Projects',
  description: 'List your Reap projects, newest first, by type, status, title or date',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists Reap projects, newest first, optionally only some types (clipping, captions, reframe, dubbing, transcription), some statuses, a title search, or a creation date range. Use it to find a project ID by title; use Get Project Status when you already have the ID. Safe to repeat.',
    idempotent: true,
  },
  props: {
    projectType: Property.StaticMultiSelectDropdown({
      displayName: 'Type',
      description: 'Leave empty for projects of every type.',
      required: false,
      options: {
        options: [
          { label: 'Clips', value: 'clipping' },
          { label: 'Captions', value: 'captions' },
          { label: 'Reframe', value: 'reframe' },
          { label: 'Dubbing', value: 'dubbing' },
          { label: 'Transcription', value: 'transcription' },
        ],
      },
    }),
    status: Property.StaticMultiSelectDropdown({
      displayName: 'Status',
      description: 'Leave empty for projects of every status.',
      required: false,
      options: {
        options: [
          { label: 'Completed', value: 'completed' },
          { label: 'Processing', value: 'processing' },
          { label: 'Queued', value: 'queued' },
          { label: 'Prepped', value: 'prepped' },
          { label: 'Draft', value: 'draft' },
          { label: 'Finalizing', value: 'finalizing' },
          { label: 'Failed', value: 'failed' },
          { label: 'Error', value: 'error' },
          { label: 'Invalid video', value: 'invalid' },
          { label: 'Expired', value: 'expired' },
        ],
      },
    }),
    search: Property.ShortText({
      displayName: 'Title Contains',
      description: 'Only projects whose title contains this text. Upper and lower case do not matter.',
      required: false,
    }),
    createdAfter: Property.DateTime({ displayName: 'Created After', description: 'Only projects created after this time.', required: false }),
    createdBefore: Property.DateTime({ displayName: 'Created Before', description: 'Only projects created before this time.', required: false }),
    limit: Property.Number({
      displayName: 'Maximum Projects',
      description: 'The most projects to return.',
      required: false,
      defaultValue: 20,
    }),
  },
  async run({ auth, propsValue }) {
    const projectType = reapApi.strings(propsValue.projectType);
    const status = reapApi.strings(propsValue.status);
    const projects = await reapApi.list({
      apiKey: auth.secret_text,
      path: '/get-all-projects',
      key: 'projects',
      query: {
        projectType: projectType.length > 0 ? projectType : undefined,
        status: status.length > 0 ? status : undefined,
        search: reapApi.text(propsValue.search),
        createdAfter: unixSeconds({ name: 'Created After', value: propsValue.createdAfter }),
        createdBefore: unixSeconds({ name: 'Created Before', value: propsValue.createdBefore }),
      },
      limit: Math.max(1, propsValue.limit ?? 20),
    });
    return projects.map(reapApi.project);
  },
});

function unixSeconds({ name, value }: { name: string; value: unknown }): string | undefined {
  const given = reapApi.text(value);
  if (given === undefined) {
    return undefined;
  }
  const time = Date.parse(given);
  if (Number.isNaN(time)) {
    throw new Error(`${name} is not a date Reap can read: "${given}". Use a date like 2026-01-31T09:00:00Z.`);
  }
  return String(Math.floor(time / 1000));
}
