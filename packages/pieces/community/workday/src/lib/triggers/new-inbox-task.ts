import { DedupeStrategy, Polling, pollingHelper } from '@activepieces/pieces-common';
import {
	AppConnectionValueForAuthProperty,
	StaticPropsValue,
	TriggerStrategy,
	createTrigger,
} from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

const props = {
	connectionNotice: workdayProps.connectionNotice({
		connection: 'oauth',
		extra: 'Checks up to 100 waiting tasks of the connected user.',
	}),
};

const polling: Polling<
	AppConnectionValueForAuthProperty<typeof workdayAuth>,
	StaticPropsValue<typeof props>
> = {
	strategy: DedupeStrategy.LAST_ITEM,
	items: async ({ auth }) => {
		const items = await workdayApi.listInboxTasks({ auth });
		return items.map((item) => ({
			id: JSON.stringify(item),
			data: item,
		}));
	},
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
	async test(context) {
		return await pollingHelper.test(polling, context);
	},
	async onEnable(context) {
		await pollingHelper.onEnable(polling, context);
	},
	async onDisable(context) {
		await pollingHelper.onDisable(polling, context);
	},
	async run(context) {
		return await pollingHelper.poll(polling, context);
	},
});
