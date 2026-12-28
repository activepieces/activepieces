import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioAuth } from '../auth';
import { createCommentOutputSchema } from '../output-schemas';

export const createCommentAction = createAction({
  auth: podioAuth,
  name: 'create_comment',
  outputSchema: createCommentOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Comment',
  description: 'Post a comment on an item or task.',
  audience: 'human',
  aiMetadata: { description: 'Posts a text comment on a Podio item or task, chosen via the comment-on type and object id, with optional file or embed attachments. Use to add a note or reply to a record; requires the target type/id and comment text. Not idempotent — each call posts a separate comment.', idempotent: false },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'What to comment on', icon: 'inbox', props: ['type', 'orgId', 'spaceId', 'appId', 'id'] },
    { key: 'comment', display: 'section', label: 'Your comment', icon: 'text', props: ['value', 'fileIds', 'embedUrl'] },
  ],
  props: {
    type: Property.Dropdown({
      auth: podioAuth,
      displayName: 'Comment On',
      required: true,
      refreshers: [],
      options: async () => {
        return {
          options: [
            { label: 'Item', value: 'item' },
            { label: 'Task', value: 'task' },
          ],
        };
      },
    }),
    orgId: podioProps.orgId({ required: false }),
    spaceId: podioProps.spaceId({ required: false, description: 'Narrows the lists below.' }),
    appId: podioProps.appId({ required: false, description: 'Only needed to list items to pick from.' }),
    id: podioProps.commentObjectId({ required: true }),

    value: Property.LongText({
      displayName: 'Comment Text',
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
    embedId: Property.Number({
      displayName: 'Link ID',
      description: 'ID of a link already added to Podio. Use this or Link.',
      required: false,
      advanced: true,
    }),
    externalId: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID for this comment, from another system.',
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

    hook: podioProps.hook({ required: false, advanced: true }),
    silent: podioProps.silent({ required: false, advanced: true }),
  },
  async run(context) {
    const {
      spaceId,
      type, 
      id, 
      value, 
      externalId, 
      fileIds, 
      embedId, 
      embedUrl, 
      alertInvite, 
      silent, 
      hook 
    } = context.propsValue;

    if (!type) {
      throw new Error('Comment target type is required. Please select what type of object to comment on.');
    }

    if (!id) {
      throw new Error('Object is required. Please select the specific object to comment on.');
    }

    if (!value || typeof value !== 'string' || value.trim().length === 0) {
      throw new Error('Comment text is required and cannot be empty.');
    }

    if (fileIds && !Array.isArray(fileIds)) {
      throw new Error('Attach Files must be provided as an array.');
    }

    if (embedId && typeof embedId !== 'number') {
      throw new Error('Link ID must be a number.');
    }

    const body: CreateCommentBody = {
      value: value.trim(),
    };

    if (externalId && externalId.trim()) {
      body.external_id = externalId.trim();
    }

    if (fileIds && Array.isArray(fileIds) && fileIds.length > 0) {
      body.file_ids = fileIds;
    }

    if (embedId) {
      body.embed_id = embedId;
    }

    if (embedUrl && embedUrl.trim()) {
      body.embed_url = embedUrl.trim();
    }

    if (typeof alertInvite === 'boolean') {
      body.alert_invite = alertInvite;
    }

    const queryParams: QueryParams = {};
    if (typeof silent === 'boolean') {
      queryParams['silent'] = silent.toString();
    }
    if (typeof hook === 'boolean') {
      queryParams['hook'] = hook.toString();
    }

    return await podioClient.request<{
      comment_id: number;
    }>({
      method: HttpMethod.POST,
      auth: context.auth,
      path: `/comment/${type}/${id}`,
      body,
      query: queryParams,
    });
  },
});

type CreateCommentBody = {
  value: string;
  external_id?: string;
  file_ids?: unknown[];
  embed_id?: number;
  embed_url?: string;
  alert_invite?: boolean;
};
