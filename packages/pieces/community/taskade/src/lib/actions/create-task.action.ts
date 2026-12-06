import { taskadeAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { taskadeProps } from '../common/props';
import { HttpMethod } from '@activepieces/pieces-common';
import { taskadeApi } from '../common/client';
import { taskadeTasks } from '../common/tasks';
import { CreateTaskResponse } from '../common/types';
import { taskadeOutputSchemas } from '../output-schemas';

export const createTaskAction = createAction({
	auth: taskadeAuth,
	name: 'taskade-create-task',
	classification: 'WRITE',
	displayName: 'Create Task',
	description: 'Creates a new task.',
	audience: 'human',
	aiMetadata: { description: 'Adds a new task to a Taskade project, with the task body supplied as markdown or plain text and positioned at the start or end of the project. Use to append work items to an existing project; requires the target project id. Creates a new task on every call, so it is not idempotent.', idempotent: false },
	propertyGroups: [
		{ key: 'project', display: 'section', label: 'Project', icon: 'file', props: ['workspace_id', 'folder_id', 'project_id'] },
		{ key: 'task', display: 'section', label: 'New Task', icon: 'text', props: ['content_type', 'content', 'placement'] },
	],
	props: {
		workspace_id: taskadeProps.workspace_id,
		folder_id: taskadeProps.folder_id,
		project_id: taskadeProps.project_id,
		content_type: Property.StaticDropdown({
			displayName: 'Text Format',
			display: 'cards',
			required: true,
			defaultValue: 'text/markdown',
			options: {
				disabled: false,
				options: [
					{
						label: 'Markdown',
						value: 'text/markdown',
						description: 'Formatted text',
						icon: 'markdown',
					},
					{
						label: 'Plain text',
						value: 'text/plain',
						description: 'No formatting',
						icon: 'text',
					},
				],
			},
		}),
		content: Property.LongText({
			displayName: 'Task Content',
			description: 'Up to 2,000 characters.',
			required: true,
		}),
		placement: Property.StaticDropdown({
			displayName: 'Position',
			display: 'cards',
			description: 'Where to add the task.',
			required: true,
			defaultValue: 'afterbegin',
			options: {
				disabled: false,
				options: [
					{
						label: 'Top of project',
						value: 'afterbegin',
					},
					{
						label: 'Bottom of project',
						value: 'beforeend',
					},
				],
			},
		}),
	},
	outputSchema: taskadeOutputSchemas['legacyCreateTask'],
	async run(context) {
		const { project_id, content_type, content, placement } = context.propsValue;
		const text = taskadeTasks.validateTaskText({ value: content, label: 'Task Content', singleLine: false });
		return taskadeApi.request<CreateTaskResponse>({
			token: context.auth.secret_text,
			method: HttpMethod.POST,
			path: `/projects/${taskadeApi.seg({ value: project_id, label: 'Project' })}/tasks`,
			operation: 'create task',
			body: { tasks: [{ content: text, contentType: content_type, placement }] },
		});
	},
});
