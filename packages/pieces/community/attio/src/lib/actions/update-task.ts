import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { attioAuth } from '../auth';
import { attioApiCall } from '../common/client';
import { linkedRecordDropdown, objectTypeIdDropdown, taskIdDropdown } from '../common/props';
import { isNil } from '@activepieces/pieces-framework';
import { updateTaskOutputSchema } from '../output-schemas';

export const updateTaskAction = createAction({
	auth: attioAuth,
	name: 'update_task',
	outputSchema: updateTaskOutputSchema,
	classification: 'WRITE',
	displayName: 'Update Task',
	description: 'Updates a task. Fields left empty keep their current value.',
	audience: 'human',
	aiMetadata: { description: 'Updates an existing task by ID, changing any supplied fields: content, deadline, completion status, linked record, or assignee email. At least one field must be provided. Choose this to modify a task you already know the ID of. Idempotent — re-applying the same values leaves the task in the same state.', idempotent: true },
	propertyGroups: [
		{ key: 'task', display: 'section', label: 'Task to Update', icon: 'inbox', props: ['task_id'] },
		{ key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['emptyFieldsNote', 'deadline_at', 'is_completed', 'assignee_email'] },
		{ key: 'link', display: 'section', label: 'Linked To', icon: 'paperclip', props: ['linkNote', 'linked_object', 'linked_record_id'] },
	],
	props: {
		task_id: taskIdDropdown({
			displayName: 'Task',
			required: true,
		}),
		emptyFieldsNote: Property.MarkDown({
			value: 'Fields left empty keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		deadline_at: Property.DateTime({
			displayName: 'Deadline',
			width: 'half',
			required: false,
		}),
		is_completed: Property.StaticDropdown({
			displayName: 'Completion Status',
			width: 'half',
			required: false,
			options: {
				disabled: false,
				options: [
					{ label: 'Completed', value: 'true' },
					{ label: 'Incomplete', value: 'false' },
				],
			},
		}),
		assignee_email: Property.ShortText({
			displayName: 'Assignee Email',
			description: "Workspace member's email. Replaces the current assignees.",
			required: false,
		}),
		linkNote: Property.MarkDown({
			value: 'Fill both fields to change the linked record.',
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
		content: Property.LongText({
			displayName: 'Task Content',
			description: "Attio can't change a task's text. Leave this empty.",
			advanced: true,
			required: false,
		}),
	},
	async run(context) {
		const { task_id, content, deadline_at, is_completed, linked_object, linked_record_id, assignee_email } =
			context.propsValue;

		if (content) {
			throw new Error("Attio can't change a task's text. Clear Task Content and try again.");
		}

		const body: Record<string, unknown> = {};

		if (!isNil(deadline_at)) body['deadline_at'] = deadline_at;
		if (!isNil(is_completed)) body['is_completed'] = is_completed === 'true';

		if (linked_object && linked_record_id) {
			body['linked_records'] = [
				{ target_object: linked_object, target_record_id: linked_record_id },
			];
		}

		if (assignee_email) {
			body['assignees'] = [{ workspace_member_email_address: assignee_email }];
		}

		if (Object.keys(body).length === 0) {
			throw new Error('At least one field must be provided to update the task.');
		}

		const response = await attioApiCall<{ data: Record<string, unknown> }>({
			accessToken: context.auth.secret_text,
			method: HttpMethod.PATCH,
			resourceUri: `/tasks/${task_id}`,
			body: { data: body },
		});

		return response.data;
	},
});
