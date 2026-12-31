import { TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';
import { workdayUtils } from '../common/utils';

import type { WorkdayRecord } from '../common/types';

const props = {
	connectionNotice: workdayProps.connectionNotice({ connection: 'oauth' }),
};

export const newInboxTaskTrigger = createTrigger({
	auth: workdayAuth,
	name: 'new_inbox_task',
	classification: 'READ',
	displayName: 'New Inbox Task',
	description: 'Triggers when a new inbox task is assigned in Workday.',
	aiMetadata: {
		description:
			'Fires when a new business-process task awaiting the connected user’s action appears in their Workday inbox, detected by polling transactions awaiting action. Represents a pending approval/review assignment. Use to auto-handle or notify on incoming Workday tasks (pair with the Approve Task action).',
	},
	props,
	sampleData: {
		businessProcess: {
			id: '6a8c0e2a4c6e4a8c9e1a3c5e7a9c1e3a',
			descriptor: 'Time Off Request: John Smith',
		},
	},
	type: TriggerStrategy.POLLING,
	async test({ auth }) {
		const tasks = await workdayApi.listInboxTasks({ auth });
		return tasks.slice(0, 5);
	},
	async onEnable({ auth, store, isRepublish }) {
		if (isRepublish) {
			const seenTaskIds = await store.get<string[]>(SEEN_TASK_IDS_KEY);
			const lastItem = await store.get<string>(LEGACY_LAST_ITEM_KEY);
			if (seenTaskIds || lastItem) {
				return;
			}
		}
		const tasks = await workdayApi.listInboxTasks({ auth });
		await store.put(
			SEEN_TASK_IDS_KEY,
			tasks.map((task) => readTaskId({ task })),
		);
	},
	async onDisable() {
		return;
	},
	async run({ auth, store }) {
		const tasks = await workdayApi.listInboxTasks({ auth });
		const seenTaskIds = await store.get<string[]>(SEEN_TASK_IDS_KEY);
		const newTasks = seenTaskIds
			? tasksNotSeen({ tasks, seenTaskIds })
			: tasksBeforeLastItem({
					tasks,
					lastItem: await store.get<string>(LEGACY_LAST_ITEM_KEY),
			  });
		await store.put(
			SEEN_TASK_IDS_KEY,
			tasks.map((task) => readTaskId({ task })),
		);
		return newTasks;
	},
});

function readTaskId({ task }: { task: WorkdayRecord }): string {
	const id = workdayUtils.readNestedId({ value: task['businessProcess'] });
	return typeof id === 'string' ? id : JSON.stringify(task);
}

function tasksNotSeen({
	tasks,
	seenTaskIds,
}: {
	tasks: WorkdayRecord[];
	seenTaskIds: string[];
}): WorkdayRecord[] {
	const seen = new Set(seenTaskIds);
	return tasks.filter((task) => !seen.has(readTaskId({ task })));
}

function tasksBeforeLastItem({
	tasks,
	lastItem,
}: {
	tasks: WorkdayRecord[];
	lastItem: string | null;
}): WorkdayRecord[] {
	const lastItemIndex = tasks.findIndex((task) => JSON.stringify(task) === lastItem);
	return lastItemIndex === -1 ? tasks : tasks.slice(0, lastItemIndex);
}

const SEEN_TASK_IDS_KEY = 'seenTaskIds';
const LEGACY_LAST_ITEM_KEY = 'lastItem';
