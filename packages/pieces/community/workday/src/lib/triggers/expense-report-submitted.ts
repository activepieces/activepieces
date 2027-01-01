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
			typeIds: [EXPENSE_REPORT_EVENT_TYPE_ID],
		});
		return rows.map((row) => ({
			epochMilliSeconds: dayjs(String(row['dateAndTimeInitiated'])).valueOf(),
			data: {
				id: workdayUtils.readNestedId({ value: row['businessProcessEvent'] }),
				descriptor: workdayUtils.readNestedDescriptor({ value: row['businessProcessEvent'] }),
				createdDate: row['dateAndTimeInitiated'],
				...row,
			},
		}));
	},
};

export const expenseReportSubmittedTrigger = createTrigger({
	auth: workdayAuth,
	name: 'expense_report_submitted',
	classification: 'READ',
	displayName: 'Expense Report Submitted',
	description: 'Triggers when an expense report is submitted in Workday.',
	aiMetadata: {
		description:
			'Fires when an expense report is submitted in Workday, detected by polling Expense Report Event business process transactions by their initiation time. Represents an expense submission event. Use to start expense review or reimbursement automation.',
	},
	props,
	sampleData: {
		id: '4b7e9a1c2d5f48e3a6b0c8d1f2e3a4b5',
		descriptor: 'Expense Report: EXP-00412',
		createdDate: '2026-10-01T09:00:00.000Z',
		businessProcessEvent: {
			id: '4b7e9a1c2d5f48e3a6b0c8d1f2e3a4b5',
			descriptor: 'Expense Report: EXP-00412',
		},
		businessProcessType: {
			id: '77705ce8252a4a089feff77ee9c8417e',
			descriptor: 'Expense Report Event',
		},
		worker: {
			id: '3aa5550b7fe348b98d7b5741afc65534',
			descriptor: 'John Smith',
		},
		subject: {
			id: '5c8d1e2f3a4b4c6d9e0f1a2b3c4d5e6f',
			descriptor: 'EXP-00412',
		},
		dateAndTimeInitiated: '2026-10-01T09:00:00.000Z',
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

const EXPENSE_REPORT_EVENT_TYPE_ID = '77705ce8252a4a089feff77ee9c8417e';
