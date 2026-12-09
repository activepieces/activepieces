import { Property, createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, getTasksInListDropdown, createTodoClient } from '../common';
import { microsoftToDoAuth } from '../auth';
import { TodoTask } from '@microsoft/microsoft-graph-types';
import { createTaskOutputSchema } from '../output-schemas';

export const getTaskAction = createAction({
    auth: microsoftToDoAuth,
    name: 'get_task',
    outputSchema: createTaskOutputSchema,
    classification: 'READ',
    displayName: 'Get Task',
    description: 'Gets a task\'s details.',
    audience: 'human',
    aiMetadata: { description: 'Retrieve the full details of a single Microsoft To Do task by its task list id and task id. Use when you already know the exact task and need its current fields (title, status, dates, etc.). Read-only and idempotent.', idempotent: true },
    props: {
        task_list_id: Property.Dropdown({
   auth: microsoftToDoAuth,
            displayName: 'Task List',
            description: 'The list that holds the task.',
            required: true,
            refreshers: [],
            options: async ({ auth }) => {
                const authValue = auth as OAuth2PropertyValue;
                if (!authValue?.access_token) {
                    return {
                        disabled: true,
                        placeholder: 'Connect your account first',
                        options: [],
                    };
                }
                return await getTaskListsDropdown(authValue);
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
    },
    propertyGroups: [
        { key: 'task', display: 'section', label: 'Task', icon: 'inbox', props: ['task_list_id', 'task_id'] },
    ],
    async run(context) {
        const { auth, propsValue } = context;
        const { task_list_id, task_id } = propsValue;

        if (!task_list_id || !task_id) {
            throw new Error('Task List ID and Task ID are required');
        }

        const client = createTodoClient(auth);

        try {
            const response = await client
                .api(`/me/todo/lists/${task_list_id}/tasks/${task_id}`)
                .get();

            return response as TodoTask;
        } catch (error: any) {
            throw new Error(`Failed to get task: ${error?.message || error}`);
        }
    },
});