import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioUtils } from '../common/utils';
import { podioAuth } from '../auth';
import { createStatusOutputSchema } from '../output-schemas';

export const createStatusAction = createAction({
  auth: podioAuth,
  name: 'create_status',
  outputSchema: createStatusOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Status Update',
  description: 'Post a status update to a workspace.',
  audience: 'human',
  aiMetadata: { description: 'Posts a status update to a Podio workspace (space) stream, optionally with file/embed attachments or an attached poll. Use to share an announcement or post to a space feed; requires the space id and a status message. Not idempotent — each call posts a new status update.', idempotent: false },
  propertyGroups: [
    { key: 'where', display: 'section', label: 'Where to post', icon: 'users', props: ['orgId', 'spaceId'] },
    { key: 'status', display: 'section', label: 'Status update', icon: 'text', props: ['value', 'fileIds', 'embedUrl'] },
  ],
  props: {
    orgId: podioProps.orgId({ required: true }),
    spaceId: podioProps.spaceId({ required: true }),

    value: Property.LongText({
      displayName: 'Status Message',
      required: true,
    }),

    fileIds: Property.Array({
      displayName: 'Attach Files',
      description: 'IDs of files already uploaded to Podio.',
      required: false,
    }),
    embedUrl: Property.ShortText({
      displayName: 'Link',
      description: 'A web page to attach.',
      placeholder: 'https://example.com',
      required: false,
    }),

    question: Property.Object({
      displayName: 'Poll',
      description: 'Keys: text (the question) and options, such as ["Yes", "No"].',
      required: false,
      advanced: true,
    }),

    embedId: Property.Number({
      displayName: 'Link ID',
      description: 'ID of a link already added to Podio. Use this or Link.',
      required: false,
      advanced: true,
    }),

    alertInvite: Property.Checkbox({
      displayName: 'Auto-Invite Mentioned Users',
      description: 'Invites mentioned people who are not in the workspace yet.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run(context) {
    const { 
      spaceId, 
      value, 
      fileIds, 
      embedId, 
      embedUrl, 
      question, 
      alertInvite 
    } = context.propsValue;

    if (!spaceId) {
      throw new Error('Workspace selection is required. Please select a workspace to post your status to.');
    }

    if (!value || typeof value !== 'string' || value.trim().length === 0) {
      throw new Error('Status message is required and cannot be empty.');
    }

    if (fileIds && !Array.isArray(fileIds)) {
      throw new Error('Attach Files must be provided as an array.');
    }

    if (embedId && typeof embedId !== 'number') {
      throw new Error('Link ID must be a number.');
    }

    const poll = question && question['options'] !== undefined
      ? { ...question, options: podioUtils.parseStructured({ value: question['options'] }) }
      : question;

    if (poll && typeof poll === 'object' && Object.keys(poll).length > 0) {
      if (!poll['text'] || typeof poll['text'] !== 'string') {
        throw new Error('Poll question must have a "text" property with the question text.');
      }
      if (!poll['options'] || !Array.isArray(poll['options']) || poll['options'].length === 0) {
        throw new Error('Poll question must have an "options" array with at least one choice.');
      }
    }

    const body: CreateStatusBody = {
      value: value.trim(),
    };

    if (fileIds && Array.isArray(fileIds) && fileIds.length > 0) {
      body.file_ids = fileIds;
    }

    if (embedId) {
      body.embed_id = embedId;
    }

    if (embedUrl && embedUrl.trim()) {
      body.embed_url = embedUrl.trim();
    }

    if (poll && typeof poll === 'object' && poll['text'] && poll['options']) {
      body.question = poll;
    }

    const queryParams: QueryParams = {};
    if (typeof alertInvite === 'boolean') {
      queryParams['alert_invite'] = alertInvite.toString();
    }

    return await podioClient.request<{
      status_id: number;
    }>({
      method: HttpMethod.POST,
      auth: context.auth,
      path: `/status/space/${spaceId}/`,
      body,
      query: queryParams,
    });
  },
});

type CreateStatusBody = {
  value: string;
  file_ids?: unknown[];
  embed_id?: number;
  embed_url?: string;
  question?: Record<string, unknown>;
};
