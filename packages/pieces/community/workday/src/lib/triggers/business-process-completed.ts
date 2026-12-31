import dayjs from 'dayjs';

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
import { workdayUtils } from '../common/utils';

const props = {
	connectionNotice: workdayProps.connectionNotice({ connection: 'oauth' }),
};

const polling: Polling<
	AppConnectionValueForAuthProperty<typeof workdayAuth>,
	StaticPropsValue<typeof props>
> = {
	strategy: DedupeStrategy.TIMEBASED,
	items: async ({ auth, lastFetchEpochMS }) => {
		const rows = await workdayApi.listBusinessProcessTransactions({
			auth,
			momentField: 'dateAndTimeCompleted',
			sinceEpochMS: lastFetchEpochMS,
			completedOnly: true,
		});
		return rows.map((row) => ({
			epochMilliSeconds: dayjs(String(row['dateAndTimeCompleted'])).valueOf(),
			data: {
				id: workdayUtils.readNestedId({ value: row['businessProcessEvent'] }),
				descriptor: workdayUtils.readNestedDescriptor({ value: row['businessProcessEvent'] }),
				completedDate: row['dateAndTimeCompleted'],
				...row,
			},
		}));
	},
};

export const businessProcessCompletedTrigger = createTrigger({
	auth: workdayAuth,
	name: 'business_process_completed',
	classification: 'READ',
	displayName: 'Business Process Event Completed',
	description: 'Triggers when a business process event is completed in Workday.',
	aiMetadata: {
		description:
			'Fires when a Workday business process completes (e.g. a hire, change-job, or approval workflow reaches its end state), detected by polling business process transactions with status Successfully Completed by their completion time. Use to run downstream automation once a Workday workflow finishes.',
	},
	props,
	sampleData: {
		id: '9d2a6c4be8f14a0c8b7e1f3a5c9d2e41',
		descriptor: 'Hire: John Smith',
		completedDate: '2026-10-01T14:30:00.000Z',
		businessProcessEvent: {
			id: '9d2a6c4be8f14a0c8b7e1f3a5c9d2e41',
			descriptor: 'Hire: John Smith',
		},
		businessProcessType: {
			id: 'd8c1f0a7b35e4f2a9c6d1e8b4a7f3c52',
			descriptor: 'Hire',
		},
		worker: {
			id: '7c1f5a0e2b914d0f9a3e6b8d4c2f1a90',
			descriptor: 'Jane Doe',
		},
		subject: {
			id: '3aa5550b7fe348b98d7b5741afc65534',
			descriptor: 'John Smith',
		},
		dateAndTimeInitiated: '2026-10-01T09:15:00.000Z',
		dateAndTimeCompleted: '2026-10-01T14:30:00.000Z',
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
