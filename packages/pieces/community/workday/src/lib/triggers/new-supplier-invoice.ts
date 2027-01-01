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
	connectionNotice: workdayProps.connectionNotice({
		connection: 'oauth',
		extra: 'Fires when the request is submitted, before any approval.',
	}),
};

const polling: Polling<
	AppConnectionValueForAuthProperty<typeof workdayAuth>,
	StaticPropsValue<typeof props>
> = {
	strategy: DedupeStrategy.TIMEBASED,
	items: async ({ auth, lastFetchEpochMS }) => {
		const rows = await workdayApi.listBusinessProcessTransactions({
			auth,
			momentField: 'dateAndTimeInitiated',
			sinceEpochMS: lastFetchEpochMS,
			typeIds: [SUPPLIER_INVOICE_EVENT_TYPE_ID],
		});
		return rows.map((row) => ({
			epochMilliSeconds: dayjs(String(row['dateAndTimeInitiated'])).valueOf(),
			data: {
				id: workdayUtils.readNestedId({ value: row['subject'] }),
				descriptor: workdayUtils.readNestedDescriptor({ value: row['subject'] }),
				createdDate: row['dateAndTimeInitiated'],
				...row,
			},
		}));
	},
};

export const newSupplierInvoiceTrigger = createTrigger({
	auth: workdayAuth,
	name: 'new_supplier_invoice',
	classification: 'READ',
	displayName: 'New Supplier Invoice',
	description: 'Triggers when a new supplier invoice is submitted in Workday.',
	aiMetadata: {
		description:
			'Fires when a new supplier invoice is created in Workday, detected by polling Supplier Invoice Event business process transactions by their initiation time. Represents a supplier-invoice creation event. Use to route invoices into approval, accounting, or payment automation.',
	},
	props,
	sampleData: {
		id: '0a1b2c3d4e5f46a7b8c9d0e1f2a3b4c5',
		descriptor: 'SINV-10000885',
		createdDate: '2026-10-01T12:00:00.000Z',
		businessProcessEvent: {
			id: 'f1a2b3c4d5e64f708192a3b4c5d6e7f8',
			descriptor: 'Supplier Invoice: SINV-10000885',
		},
		businessProcessType: {
			id: '48b49c6d25a74247b7b9d0d6f6593d72',
			descriptor: 'Supplier Invoice Event',
		},
		worker: {
			id: '7c1f5a0e2b914d0f9a3e6b8d4c2f1a90',
			descriptor: 'Jane Doe',
		},
		subject: {
			id: '0a1b2c3d4e5f46a7b8c9d0e1f2a3b4c5',
			descriptor: 'SINV-10000885',
		},
		dateAndTimeInitiated: '2026-10-01T12:00:00.000Z',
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

const SUPPLIER_INVOICE_EVENT_TYPE_ID = '48b49c6d25a74247b7b9d0d6f6593d72';
