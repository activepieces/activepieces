import { Property, createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, getTasksInListDropdown, createTodoClient } from '../common';
import { TaskFileAttachment } from '@microsoft/microsoft-graph-types';
import { microsoftToDoAuth } from '../auth';
import { addAttachmentOutputSchema } from '../output-schemas';

export const addAttachmentAction = createAction({
    auth: microsoftToDoAuth,
    name: 'add_attachment',
    outputSchema: addAttachmentOutputSchema,
    classification: 'WRITE',
    displayName: 'Add Attachment',
    description: 'Attaches a file to a task.',
    audience: 'human',
    aiMetadata: { description: 'Upload a file as an attachment onto a specific Microsoft To Do task, identified by task list id and task id. Handles both small files (inline upload) and larger ones (chunked upload session) automatically; files must be 25 MB or smaller. Use to attach a document to a task. Not idempotent — each call adds another attachment even if the same file was already attached.', idempotent: false },
    props: {
        task_list_id: Property.Dropdown({
   auth: microsoftToDoAuth,
            displayName: 'Task List',
            description: 'The list that holds the task.',
            required: true,
            refreshers: [],
            options: async ({ auth }) => {
                if (!(auth as OAuth2PropertyValue)?.access_token) {
                    return {
                        disabled: true,
                        placeholder: 'Connect your account first',
                        options: [],
                    };
                }
                return await getTaskListsDropdown(auth as OAuth2PropertyValue);
            },
        }),
        task_id: Property.Dropdown({
   auth: microsoftToDoAuth,
            displayName: 'Task',
            description: 'Pick a task, or map a task ID from an earlier step.',
            required: true,
            refreshers: ['task_list_id'],
            options: async ({ auth, task_list_id }) => {
                const authValue = auth as OAuth2PropertyValue;
                if (!authValue?.access_token || !task_list_id) {
                    return {
                        disabled: true,
                        placeholder: !authValue?.access_token
                            ? 'Connect your account first'
                            : 'Select a task list first',
                        options: [],
                    };
                }
                return await getTasksInListDropdown(authValue, task_list_id as string);
            },
        }),
        file: Property.File({
            displayName: 'File',
            description: 'Up to 25 MB.',
            required: true,
        }),
        filename: Property.ShortText({
            displayName: 'Attachment Name',
            description: 'Leave empty to use the file\'s own name.',
            placeholder: 'report.pdf',
            required: false,
        }),
    },
    propertyGroups: [
        { key: 'task', display: 'section', label: 'Task', icon: 'inbox', props: ['task_list_id', 'task_id'] },
        { key: 'attachment', display: 'section', label: 'Attachment', icon: 'paperclip', props: ['file', 'filename'] },
    ],
    async run(context) {
        const { auth, propsValue } = context;
        const { task_list_id, task_id, file, filename } = propsValue;

        if (!task_list_id || !task_id) {
            throw new Error('Task List ID and Task ID are required');
        }

        if (!file || !file.data) {
            throw new Error('File or file data is missing. Please provide a valid file.');
        }

        const fileSizeInBytes = file.data.length;
        const fileSizeInMB = fileSizeInBytes / (1024 * 1024);
        const attachmentName = filename || file.filename;

        if (fileSizeInMB > 25) {
            throw new Error(`File size (${fileSizeInMB.toFixed(2)} MB) exceeds the 25 MB limit.`);
        }

        const client = createTodoClient(auth);

        try {
            if (fileSizeInMB < 3) {
                const attachmentBody = {
                    '@odata.type': '#microsoft.graph.taskFileAttachment',
                    name: attachmentName,
                    contentBytes: file.data.toString('base64'),
                    contentType: file.extension ? `application/${file.extension}` : 'application/octet-stream',
                };

                const response = await client
                    .api(`/me/todo/lists/${task_list_id}/tasks/${task_id}/attachments`)
                    .post(attachmentBody);

                return response as TaskFileAttachment;
            }

            const uploadSession = await client
                .api(`/me/todo/lists/${task_list_id}/tasks/${task_id}/attachments/createUploadSession`)
                .post({
                    attachmentInfo: {
                        attachmentType: 'file',
                        name: attachmentName,
                        size: fileSizeInBytes,
                    },
                });

            const uploadUrl = uploadSession.uploadUrl;
            const chunkSize = 4 * 1024 * 1024;
            let uploadedBytes = 0;

            while (uploadedBytes < fileSizeInBytes) {
                const chunkEnd = Math.min(uploadedBytes + chunkSize, fileSizeInBytes);
                const chunk = file.data.slice(uploadedBytes, chunkEnd);
                const contentRange = `bytes ${uploadedBytes}-${chunkEnd - 1}/${fileSizeInBytes}`;

                const uploadResponse = await client
                    .api(uploadUrl)
                    .headers({
                        'Content-Length': chunk.length.toString(),
                        'Content-Range': contentRange,
                        'Content-Type': 'application/octet-stream',
                    })
                    .put(chunk);

                uploadedBytes = chunkEnd;

                if (uploadedBytes >= fileSizeInBytes) {
                    return uploadResponse as TaskFileAttachment;
                }
            }

            throw new Error('Upload completed but no response received');
        } catch (error: any) {
            throw new Error(`Failed to add attachment: ${error?.message || error}`);
        }
    },
});