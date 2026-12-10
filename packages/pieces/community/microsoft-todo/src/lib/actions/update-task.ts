import { Property, createAction, OAuth2PropertyValue, MarkdownVariant } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, getTasksInListDropdown, createTodoClient } from '../common';
import { microsoftToDoAuth } from '../auth';
import { Importance, TaskStatus, TodoTask } from '@microsoft/microsoft-graph-types';
import { createTaskOutputSchema } from '../output-schemas';

export const updateTaskAction = createAction({
	auth: microsoftToDoAuth,
	name: 'update_task',
	outputSchema: createTaskOutputSchema,
	classification: 'WRITE',
	displayName: 'Update Task',
	description: 'Updates a task.',
	audience: 'human',
	aiMetadata: { description: 'Update fields of an existing Microsoft To Do task identified by its task list id and task id — title, body/notes, importance, status, due/reminder/start dates, or categories. Use to edit an already-created task; resolve the task id first via list/find actions. Idempotent in effect: re-sending the same field values converges the task to that state without additional side effects.', idempotent: true },
	props: {
		task_list_id: Property.Dropdown({
			auth: microsoftToDoAuth,
			displayName: 'Task List',
			description: 'The list that holds the task.',
			required: true,
			refreshers: [],
			options: async ({ auth }) => {
				if (!(auth as OAuth2PropertyValue)?.access_token) {
					return { disabled: true, placeholder: 'Connect your account first', options: [] };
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
		changes_info: Property.MarkDown({
			value: 'Empty fields keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		title: Property.ShortText({
			displayName: 'Title',
			placeholder: 'Buy groceries',
			required: false,
		}),
		body_content: Property.LongText({
			displayName: 'Notes',
			description: 'Plain text added to the task\'s notes.',
			required: false,
		}),
		importance: Property.StaticDropdown({
			displayName: 'Importance',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Low', value: 'low' },
					{ label: 'Normal', value: 'normal' },
					{ label: 'High', value: 'high' },
				],
			},
		}),
		status: Property.StaticDropdown({
			displayName: 'Status',
			required: false,
			width: 'half',
			options: {
				options: [
					{ label: 'Not Started', value: 'notStarted' },
					{ label: 'In Progress', value: 'inProgress' },
					{ label: 'Completed', value: 'completed' },
					{ label: 'Waiting On Others', value: 'waitingOnOthers' },
					{ label: 'Deferred', value: 'deferred' },
				],
			},
		}),
		categories: Property.ShortText({
			displayName: 'Categories',
			description: 'Separate categories with commas.',
			placeholder: 'Work, Personal',
			required: false,
		}),
		dates_info: Property.MarkDown({
			value: 'Times without a time zone are read as UTC.',
			variant: MarkdownVariant.INFO,
		}),
		start_date_time: Property.DateTime({
			displayName: 'Start Date',
			placeholder: '2026-12-31T09:00',
			required: false,
			width: 'half',
		}),
		due_date_time: Property.DateTime({
			displayName: 'Due Date',
			placeholder: '2026-12-31T17:00',
			required: false,
			width: 'half',
		}),
		reminder_date_time: Property.DateTime({
			displayName: 'Reminder',
			description: 'Turns on a reminder for this time.',
			placeholder: '2026-12-31T08:00',
			required: false,
		}),
	},
	propertyGroups: [
		{ key: 'task', display: 'section', label: 'Task to Update', icon: 'inbox', props: ['task_list_id', 'task_id'] },
		{ key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['changes_info', 'title', 'body_content', 'importance', 'status', 'categories'] },
		{ key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['dates_info', 'start_date_time', 'due_date_time', 'reminder_date_time'] },
	],
	async run(context) {
		const { auth, propsValue } = context;
		const {
			task_list_id,
			task_id,
			title,
			body_content,
			importance,
			status,
			due_date_time,
			reminder_date_time,
			start_date_time,
			categories,
		} = propsValue;

		const client = createTodoClient(auth);

		const taskBody: TodoTask = {};

		if (title) {
			taskBody.title = title;
		}

		if (body_content) {
			taskBody.body = {
				content: body_content,
				contentType: 'text',
			};
		}

		if (importance) {
			taskBody.importance = importance as Importance;
		}

		if (status) {
			taskBody.status = status as TaskStatus;
		}

		if (due_date_time) {
			taskBody.dueDateTime = {
				dateTime: due_date_time,
				timeZone: 'UTC',
			};
		}

		if (reminder_date_time) {
			taskBody.isReminderOn = true;
			taskBody.reminderDateTime = { dateTime: reminder_date_time, timeZone: 'UTC' };
		}

		if (start_date_time) {
			taskBody.startDateTime = { dateTime: start_date_time, timeZone: 'UTC' };
		}

		if (categories && categories !== '') {
			taskBody.categories = categories
				.split(',')
				.map((c) => c.trim())
				.filter((c) => c.length > 0);
		}

		const response = await client
			.api(`/me/todo/lists/${task_list_id}/tasks/${task_id}`)
			.update(taskBody);

		return response;
	},
});
