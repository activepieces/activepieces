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
			typeIds: [SUPPLIER_CHANGE_EVENT_TYPE_ID],
			completedOnly: true,
		});
		return rows.map((row) => ({
			epochMilliSeconds: dayjs(String(row['dateAndTimeCompleted'])).valueOf(),
			data: {
				id: workdayUtils.readNestedId({ value: row['subject'] }),
				descriptor: workdayUtils.readNestedDescriptor({ value: row['subject'] }),
				lastUpdated: row['dateAndTimeCompleted'],
				...row,
			},
		}));
	},
};

export const updatedSupplierTrigger = createTrigger({
	auth: workdayAuth,
	name: 'updated_supplier',
	classification: 'READ',
	displayName: 'Updated Supplier',
	description: 'Triggers when a supplier is updated in Workday.',
	aiMetadata: {
		description:
			'Fires when an existing supplier record is updated in Workday (polling). Use to react to supplier changes such as contact, banking, or status updates.',
	},
	props,
	sampleData: {
		id: 'e2b4d6f8a0c143579bdf13579ace2468',
		descriptor: 'Acme Corp',
		lastUpdated: '2026-10-01T10:00:00.000Z',
		businessProcessEvent: {
			id: '1d3f5b7d9f1a4c6e8a0c2e4a6c8e0a2c',
			descriptor: 'Supplier Change: Acme Corp',
		},
		businessProcessType: {
			id: '753afb929c24100007bb327a66aa0011',
			descriptor: 'Supplier Change',
		},
		worker: {
			id: '7c1f5a0e2b914d0f9a3e6b8d4c2f1a90',
			descriptor: 'Jane Doe',
		},
		subject: {
			id: 'e2b4d6f8a0c143579bdf13579ace2468',
			descriptor: 'Acme Corp',
		},
		dateAndTimeInitiated: '2026-10-01T09:30:00.000Z',
		dateAndTimeCompleted: '2026-10-01T10:00:00.000Z',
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

const SUPPLIER_CHANGE_EVENT_TYPE_ID = '753afb929c24100007bb327a66aa0011';
