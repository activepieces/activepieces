import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { attioApiCall } from '../common/client';
import { linkedRecordDropdown, objectTypeIdDropdown } from '../common/props';
import { createTaskOutputSchema } from '../output-schemas';

export const createTaskAction = createAction({
	auth: attioAuth,
	name: 'create_task',
	outputSchema: createTaskOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Task',
	description: 'Creates a task, with an optional linked record and assignee.',
	audience: 'human',
	aiMetadata: { description: 'Creates a new task in Attio with text content, optionally a deadline, completion flag, a linked record (object type plus record ID), and an assignee by workspace member email. Choose this to add a to-do item, optionally tied to a CRM record. Not idempotent — each call creates a separate task.', idempotent: false },
	propertyGroups: [
		{ key: 'task', display: 'section', label: 'Task', icon: 'text', props: ['content', 'deadline_at', 'is_completed', 'assignee_email'] },
		{ key: 'link', display: 'section', label: 'Linked To', icon: 'paperclip', props: ['linkNote', 'linked_object', 'linked_record_id'] },
	],
	props: {
		content: Property.LongText({
			displayName: 'Task Content',
			description: 'Plain text only.',
			required: true,
		}),
		deadline_at: Property.DateTime({
			displayName: 'Deadline',
			width: 'half',
			required: false,
		}),
		is_completed: Property.Checkbox({
			displayName: 'Mark as Completed',
			width: 'half',
			required: false,
		}),
		assignee_email: Property.ShortText({
			displayName: 'Assignee Email',
			description: 'Email of the workspace member to assign.',
			required: false,
		}),
		linkNote: Property.MarkDown({
			value: 'Fill both fields to link the task, or leave both empty.',
			variant: MarkdownVariant.INFO,
		}),
		linked_object: objectTypeIdDropdown({
			displayName: 'Linked Object',
			description: 'The object type of the record to link this task to.',
			required: false,
		}),
		linked_record_id: linkedRecordDropdown({
			displayName: 'Linked Record',
			description: 'The record to link the task to.',
			required: false,
		}),
	},
	async run(context) {
		const { content, deadline_at, is_completed, linked_object, linked_record_id, assignee_email } =
			context.propsValue;

		const linked_records: Array<Record<string, string>> = [];
		if (linked_object && linked_record_id) {
			linked_records.push({ target_object: linked_object, target_record_id: linked_record_id });
		}

		const assignees: Array<Record<string, string>> = [];
		if (assignee_email) {
			assignees.push({ workspace_member_email_address: assignee_email });
		}

		const response = await attioApiCall<{ data: Record<string, unknown> }>({
			accessToken: context.auth.secret_text,
			method: HttpMethod.POST,
			resourceUri: '/tasks',
			body: {
				data: {
					content,
					format: 'plaintext',
					deadline_at: deadline_at ?? null,
					is_completed: is_completed ?? false,
					linked_records,
					assignees,
				},
			},
		});

		return response.data;
	},
});
