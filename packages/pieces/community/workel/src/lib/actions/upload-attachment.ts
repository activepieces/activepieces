import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelAttachment, WorkelItem, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelValidation } from '../common/validation';

export const uploadAttachment = createAction({
  auth: workelAuth,
  name: 'upload_attachment',
  displayName: 'Upload Attachment to Task',
  description: 'Attaches a file to a task.',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Uploads a file and attaches it to a Workel task. Counts against the workspace storage plan. Script-bearing file types (.html, .svg, .js, …) are refused by Workel. Each run adds a new attachment.',
    idempotent: false,
  },
  props: {
    task_id: workelProps.taskId(),
    file: Property.File({
      displayName: 'File',
      required: true,
    }),
    file_name: Property.ShortText({
      displayName: 'File Name',
      description: 'Optional. Overrides the original file name (include the extension).',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const { file } = propsValue;
    const fileName = workelValidation.isBlank(propsValue.file_name) ? file.filename : String(propsValue.file_name);
    const response = await workelClient.postFile<WorkelItem<WorkelAttachment>>({
      apiKey: auth.secret_text,
      path: `/tasks/${encodeURIComponent(propsValue.task_id)}/attachments`,
      fileName,
      data: file.data,
    });
    return response.data;
  },
});
