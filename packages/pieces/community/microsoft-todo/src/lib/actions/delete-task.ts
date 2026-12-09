import { Property, createAction, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { getTaskListsDropdown, getTasksInListDropdown, createTodoClient } from '../common';
import { microsoftToDoAuth } from '../auth';
import { deleteTaskOutputSchema } from '../output-schemas';

export const deleteTaskAction = createAction({
    auth: microsoftToDoAuth,
    name: 'delete_task',
    outputSchema: deleteTaskOutputSchema,
    classification: 'DESTRUCTIVE',
    displayName: 'Delete Task',
    description: 'Deletes a task.',
    audience: 'human',
    aiMetadata: { description: 'Permanently delete a specific Microsoft To Do task identified by its task list id and task id. Use to remove a task; resolve the task id first via list/find actions. Idempotent on the end state (the task ends up gone), but destructive and irreversible — a repeat call on an already-deleted task will error.', idempotent: true },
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
            await client
                .api(`/me/todo/lists/${task_list_id}/tasks/${task_id}`)
                .delete();

            return {
                success: true,
                message: 'Task deleted successfully.',
            };
        } catch (error: any) {
            throw new Error(`Failed to delete task: ${error?.message || error}`);
        }
    },
});