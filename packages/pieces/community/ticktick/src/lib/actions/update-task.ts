import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, isNil, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import dayjs from 'dayjs';
import { ticktickAuth } from '../auth';
import { tickTickApiCall } from '../common/client';
import {
	TICKTICK_PRIORITY_HIGH,
	TICKTICK_PRIORITY_LOW,
	TICKTICK_PRIORITY_MEDIUM,
	TICKTICK_PRIORITY_NONE,
} from '../common/constants';
import { projectId, taskId } from '../common/props';
import { updateTaskOutputSchema } from '../output-schemas';


export const updateTaskAction = createAction({
	auth: ticktickAuth,
	name: 'update_task',
	outputSchema: updateTaskOutputSchema,
	classification: 'WRITE',
	displayName: 'Update Task',
	description: 'Updates an existing task.',
	audience: 'human',
	aiMetadata: {
		description:
			'Updates fields (title, content, checklist description, start/due dates, priority) on an existing TickTick task identified by its list and task ID. Only the fields you supply are changed. Use to edit a known task. Idempotent: repeating with the same values leaves the task in the same state.',
		idempotent: true,
	},
	propertyGroups: [
		{
			key: 'target',
			display: 'section',
			label: 'Task to Update',
			icon: 'inbox',
			props: ['projectId', 'taskId'],
		},
		{
			key: 'changes',
			display: 'section',
			label: 'Changes',
			icon: 'sliders',
			props: ['changesInfo', 'title', 'content', 'desc', 'startDate', 'dueDate', 'priority'],
		},
	],
	props: {
		projectId: projectId({
			displayName: 'List',
			description: 'The list that holds the task.',
			required: true,
		}),
		taskId: taskId({
			displayName: 'Task',
			description: 'Shows the open tasks in the chosen list.',
			required: true,
		}),
		changesInfo: Property.MarkDown({
			value: 'Fields left empty keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		title: Property.ShortText({
			displayName: 'Title',
			placeholder: 'e.g. Call the dentist',
			required: false,
		}),
		content: Property.LongText({
			displayName: 'Notes',
			description: 'Text shown under the task title.',
			required: false,
		}),
		desc: Property.LongText({
			displayName: 'Checklist Description',
			description: 'Replaces the current checklist description.',
			required: false,
		}),
		startDate: Property.DateTime({
			displayName: 'Start Date',
			placeholder: '2026-12-01T09:00',
			width: 'half',
			required: false,
		}),
		dueDate: Property.DateTime({
			displayName: 'Due Date',
			placeholder: '2026-12-01T09:00',
			width: 'half',
			required: false,
		}),
		priority: Property.StaticDropdown({
			displayName: 'Priority',
			required: false,
			options: {
				options: [
					{ label: 'None', value: TICKTICK_PRIORITY_NONE },
					{ label: 'Low', value: TICKTICK_PRIORITY_LOW },
					{ label: 'Medium', value: TICKTICK_PRIORITY_MEDIUM },
					{ label: 'High', value: TICKTICK_PRIORITY_HIGH },
				],
			},
		}),
	},
	async run(context) {
		const { taskId, projectId, title, content, desc, startDate, dueDate, priority } =
			context.propsValue;

		const updateTaskParams: Record<string, any> = {
			id: taskId,
			projectId: projectId as string,
		};

		if (title) updateTaskParams['title'] = title;
		if (content) updateTaskParams['content'] = content;
		if (desc) updateTaskParams['desc'] = desc;
		if (startDate)
			updateTaskParams['startDate'] = dayjs(startDate).format('YYYY-MM-DDTHH:mm:ssZZ');
		if (dueDate) updateTaskParams['dueDate'] = dayjs(dueDate).format('YYYY-MM-DDTHH:mm:ssZZ');
		if (!isNil(priority) && String(priority) !== '') updateTaskParams['priority'] = priority;

		const response = await tickTickApiCall({
			accessToken: context.auth.access_token,
			method: HttpMethod.POST,
			resourceUri: `/task/${taskId}`,
			body: updateTaskParams,
		});

		return response;
	},
});
