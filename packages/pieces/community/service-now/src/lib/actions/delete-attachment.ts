import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { createServiceNowClient, servicenowAuth } from '../common/props';

export const deleteAttachmentAction = createAction({
  auth: servicenowAuth,
  name: 'delete_attachment',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Attachment',
  description: 'Delete an attachment by its sys_id',
  audience: 'both',
  aiMetadata: {
    description:
      'Permanently deletes a file attachment identified by its attachment sys_id (look it up with Find File in list mode). Use to remove a specific attachment; this is destructive and cannot be undone. Requires the attachment sys_id.',
    idempotent: false,
  },
  props: {
    delete_warning: Property.MarkDown({
      value: 'This deletes the file in ServiceNow, also when you test the step.',
      variant: MarkdownVariant.WARNING,
    }),
    attachment_sys_id: Property.ShortText({
      displayName: 'Attachment Sys ID',
      description: 'Run Find File with List Files to get it.',
      required: true,
    }),
  },
  async run(context) {
    const { attachment_sys_id } = context.propsValue;
    const client = createServiceNowClient(context.auth);

    await client.deleteAttachment({ attachment_sys_id });

    return {
      success: true,
      attachment_sys_id,
    };
  },
});
