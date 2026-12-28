import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioAuth } from '../auth';

export const attachFileAction = createAction({
  auth: podioAuth,
  name: 'attach_file',
  classification: 'WRITE',
  displayName: 'Attach File',
  description: 'Attach a file already in Podio to an item, task, status update, comment or workspace.',
  audience: 'human',
  aiMetadata: { description: 'Attaches an already-uploaded Podio file to a target object — an item, task, status update, comment, or space — selected via the reference type and id. Use when linking an existing file to a Podio object; requires the file id, a space, and the target type/id. Not idempotent — each call adds another attachment.', idempotent: false },
  propertyGroups: [
    { key: 'file', display: 'section', label: 'File to attach', icon: 'paperclip', props: ['orgId', 'spaceId', 'fileId'] },
    { key: 'destination', display: 'section', label: 'Destination', icon: 'inbox', props: ['refType', 'appId', 'refId'] },
  ],
  props: {
    orgId: podioProps.orgId({ required: true }),
    spaceId: podioProps.spaceId({ required: true }),
    fileId: podioProps.fileId({ required: true }),

    refType: Property.Dropdown({
      auth: podioAuth,
      displayName: 'Attach To',
      required: true,
      refreshers: [],
      options: async () => {
        return {
          options: [
            { label: 'Item', value: 'item' },
            { label: 'Task', value: 'task' },
            { label: 'Status Update', value: 'status' },
            { label: 'Comment', value: 'comment' },
            { label: 'Workspace', value: 'space' },
          ],
        };
      },
    }),
    appId: podioProps.appId({ required: false, description: 'Only needed to list items to pick from.' }),
    refId: podioProps.refId({ required: true, description: 'Up to 30 items, tasks or statuses. For others or comments, map the ID.' }),

    silent: podioProps.silent({ required: false, advanced: true }),
  },
  async run(context) {
    const { fileId, orgId, spaceId, refType, refId, silent } = context.propsValue;

    if (!spaceId) {
      throw new Error('Workspace selection is required to load and attach files. Please select a workspace first.');
    }

    if (!fileId) {
      throw new Error('File selection is required. Please select a file from the dropdown.');
    }

    if (!refType) {
      throw new Error('Attach To selection is required. Please choose what type of object to attach the file to.');
    }

    if (!refId) {
      throw new Error('Object is required. Please select the specific object to attach the file to.');
    }

    if ((refType === 'status' || refType === 'task') && !spaceId) {
      throw new Error('Workspace selection is required when attaching files to status updates or tasks. Please select a workspace first.');
    }

    const body = {
      ref_type: refType,
      ref_id: refId,
    };

    const queryParams: QueryParams = {};
    if (typeof silent === 'boolean') {
      queryParams['silent'] = silent.toString();
    }

    return await podioClient.request<{
      file_id: number;
    }>({
      method: HttpMethod.POST,
      auth: context.auth,
      path: `/file/${fileId}/attach`,
      body,
      query: queryParams,
    });
  },
});
