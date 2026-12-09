import { Property, createAction, OAuth2PropertyValue, MarkdownVariant } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, createTodoClient } from '../common';
import { microsoftToDoAuth } from '../auth';
import { Importance, TaskStatus, TodoTask } from '@microsoft/microsoft-graph-types';
import { createTaskOutputSchema } from '../output-schemas';

export const createTask = createAction({
	auth: microsoftToDoAuth,
	name: 'create_task',
	outputSchema: createTaskOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Task',
	description: 'Creates a task in a list.',
	audience: 'human',
	aiMetadata: { description: 'Create a new to-do task inside a specific Microsoft To Do task list, optionally setting title, body/notes, importance, status, due/reminder/start dates, and categories. Use to add an item to a user\'s list; requires a target task list id (resolve via the list-tasks/find actions if you only have a name). Not idempotent — each call appends a new task even with identical input.', idempotent: false },
	props: {
		task_list_id: Property.Dropdown({
			auth: microsoftToDoAuth,
			displayName: 'Task List',
			description: 'The list to add the task to.',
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
		title: Property.ShortText({
			displayName: 'Title',
			placeholder: 'Buy groceries',
			required: true,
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
			defaultValue: 'notStarted',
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
		{ key: 'task', display: 'section', label: 'Task', icon: 'inbox', props: ['task_list_id', 'title', 'body_content'] },
		{ key: 'details', display: 'section', label: 'Details', icon: 'sliders', props: ['importance', 'status', 'categories'] },
		{ key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['dates_info', 'start_date_time', 'due_date_time', 'reminder_date_time'] },
	],
	async run(context) {
		const { auth, propsValue } = context;
		const {
			task_list_id,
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

		const taskBody: TodoTask = {
			title,
		};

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

		if (categories) {
			taskBody.categories = categories
				.split(',')
				.map((c) => c.trim())
				.filter((c) => c.length > 0);
		}

		const response = await client.api(`/me/todo/lists/${task_list_id}/tasks`).post(taskBody);

		return response;
	},
});
