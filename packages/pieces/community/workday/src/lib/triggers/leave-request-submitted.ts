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
			typeIds: [REQUEST_TIME_OFF_TYPE_ID, REQUEST_LEAVE_OF_ABSENCE_TYPE_ID],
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

export const leaveRequestSubmittedTrigger = createTrigger({
	auth: workdayAuth,
	name: 'leave_request_submitted',
	classification: 'READ',
	displayName: 'Leave Request Submitted',
	description: 'Triggers when a leave request is submitted in Workday.',
	aiMetadata: {
		description:
			'Fires when a time-off or leave-of-absence request is submitted in Workday, detected by polling Request Time Off and Request Leave of Absence business process transactions by their initiation time. Use to start leave approval or coverage-planning automation.',
	},
	props,
	sampleData: {
		id: 'a1f3c5e7b9d24680ace13579bdf02468',
		descriptor: 'Time Off Request: John Smith',
		createdDate: '2026-10-01T11:00:00.000Z',
		businessProcessEvent: {
			id: 'a1f3c5e7b9d24680ace13579bdf02468',
			descriptor: 'Time Off Request: John Smith',
		},
		businessProcessType: {
			id: '6e3795247ebf4915bbb22924af08119f',
			descriptor: 'Request Time Off',
		},
		worker: {
			id: '3aa5550b7fe348b98d7b5741afc65534',
			descriptor: 'John Smith',
		},
		subject: {
			id: '3aa5550b7fe348b98d7b5741afc65534',
			descriptor: 'John Smith',
		},
		dateAndTimeInitiated: '2026-10-01T11:00:00.000Z',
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

const REQUEST_TIME_OFF_TYPE_ID = '6e3795247ebf4915bbb22924af08119f';
const REQUEST_LEAVE_OF_ABSENCE_TYPE_ID = '1d07c509cca34688b3fb9c0c3dba4789';
