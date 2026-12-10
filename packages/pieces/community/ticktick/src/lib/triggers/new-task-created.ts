import { HttpMethod } from '@activepieces/pieces-common';
import { MarkdownVariant, Property, TriggerStrategy, createTrigger, isNil } from '@activepieces/pieces-framework';
import { ticktickAuth } from '../auth';
import { tickTickApiCall } from '../common/client';
import { TICKTICK_TASK_STATUS_INCOMPLETE } from '../common/constants';
import { projectId } from '../common/props';
import { newTaskCreatedOutputSchema } from '../output-schemas';

const TRIGGER_KEY = 'ticktick_new_task_trigger';

export const newTaskCreatedTrigger = createTrigger({
	auth: ticktickAuth,
	name: 'new_task_created',
	outputSchema: newTaskCreatedOutputSchema,
	classification: 'READ',
	displayName: 'New Task Created',
	description: 'Triggers when a new task is added to a list.',
	aiMetadata: {
		description:
			'Fires for each new task that appears in a selected TickTick list (project) since the last poll. Represents a newly added task; use to start a flow whenever a task is created in that list.',
	},
	props: {
		projectId: projectId({
			displayName: 'List',
			description: 'The list to watch for new tasks.',
			required: true,
		}),
		info: Property.MarkDown({
			value: 'Checks the list every few minutes. Tasks already completed are skipped.',
			variant: MarkdownVariant.INFO,
		}),
	},
	type: TriggerStrategy.POLLING,
	sampleData: {
		id: '6247ee29630c800f064fd145',
		projectId: '6226ff9877acee87727f6bca',
		title: 'Sample New Task Title',
		content: 'This is a sample task content.',
		status: TICKTICK_TASK_STATUS_INCOMPLETE,
	},
	async onEnable(context) {
		const { store, auth, propsValue } = context;

		const response = await tickTickApiCall<{ tasks?: { id: string; title: string }[] }>({
			accessToken: auth.access_token,
			method: HttpMethod.GET,
			resourceUri: `/project/${propsValue.projectId}/data`,
		});

		if (context.isRepublish && !isNil(await store.get(TRIGGER_KEY))) {
			return;
		}

		const taskIds = (response.tasks ?? []).map((task) => task.id);

		await store.put(TRIGGER_KEY, JSON.stringify(taskIds));
	},
	async onDisable(context) {
		if (context.isRepublish) {
			return;
		}
		await context.store.delete(TRIGGER_KEY);
	},
	async test(context) {
		const { auth, propsValue } = context;

		const response = await tickTickApiCall<{ tasks?: { id: string; title: string }[] }>({
			accessToken: auth.access_token,
			method: HttpMethod.GET,
			resourceUri: `/project/${propsValue.projectId}/data`,
		});

		return (response.tasks ?? []).slice(0, 5);
	},
	async run(context) {
		const { store, auth, propsValue } = context;

		const existingIds = (await store.get<string>(TRIGGER_KEY)) ?? '[]';
		const parsedExistingIds = JSON.parse(existingIds) as string[];

		const { tasks } = await tickTickApiCall<{
			tasks?: { id: string; title: string }[];
		}>({
			accessToken: auth.access_token,
			method: HttpMethod.GET,
			resourceUri: `/project/${propsValue.projectId}/data`,
		});
		const currentTasks = tasks ?? [];

		if (currentTasks.length === 0) {
			await store.put(TRIGGER_KEY, '[]');
			return [];
		}

		const newTasks = currentTasks.filter((task) => !parsedExistingIds.includes(task.id));
		const allCurrentIds = currentTasks.map((task) => task.id);

		await store.put(TRIGGER_KEY, JSON.stringify(allCurrentIds));

		if (newTasks.length === 0) {
			return [];
		}

		return newTasks;
	},
});