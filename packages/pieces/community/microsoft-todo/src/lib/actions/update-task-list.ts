import { Property, createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, createTodoClient } from '../common';
import { microsoftToDoAuth } from '../auth';
import { TodoTaskList } from '@microsoft/microsoft-graph-types';
import { taskListOutputSchema } from '../output-schemas';

export const updateTaskListAction = createAction({
    auth: microsoftToDoAuth,
    name: 'update_task_list',
    outputSchema: taskListOutputSchema,
    classification: 'WRITE',
    displayName: 'Update Task List',
    description: 'Renames a task list.',
    audience: 'human',
    aiMetadata: { description: 'Rename an existing Microsoft To Do task list, identified by its task list id, to a new display name. Use to change a list\'s title. Idempotent: re-sending the same name leaves the list in the same state. The new name is required and cannot be empty.', idempotent: true },
    props: {
        task_list_id: Property.Dropdown({
   auth: microsoftToDoAuth,
            displayName: 'Task List',
            description: 'The list to rename.',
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
        displayName: Property.ShortText({
            displayName: 'New Name',
            placeholder: 'Groceries',
            required: true,
        }),
    },
    propertyGroups: [
        { key: 'list', display: 'section', label: 'List to Rename', icon: 'inbox', props: ['task_list_id', 'displayName'] },
    ],
    async run(context) {
        const { auth, propsValue } = context;
        const { task_list_id, displayName } = propsValue;

        if (!task_list_id) {
            throw new Error('Task List ID is required');
        }

        if (!displayName || displayName.trim().length === 0) {
            throw new Error('New Name cannot be empty. Please provide a valid name for the task list.');
        }

        const client = createTodoClient(auth);

        try {
            const taskListBody: Partial<TodoTaskList> = {
                displayName: displayName.trim(),
            };

            const response = await client
                .api(`/me/todo/lists/${task_list_id}`)
                .update(taskListBody);

            return response as TodoTaskList;
        } catch (error: any) {
            throw new Error(`Failed to update task list: ${error?.message || error}`);
        }
    },
});