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
		const rows = await workdayApi.listTerminations({ auth, sinceEpochMS: lastFetchEpochMS });
		return rows.map((row) => {
			return {
				epochMilliSeconds: dayjs(String(row['dateAndTimeCompleted'])).valueOf(),
				data: {
					id: workdayUtils.readNestedId({ value: row['worker'] }),
					descriptor: workdayUtils.readNestedDescriptor({ value: row['worker'] }),
					terminationDate: row['effectiveDate'],
					...row,
				},
			};
		});
	},
};

export const employeeTerminatedTrigger = createTrigger({
	auth: workdayAuth,
	name: 'employee_terminated',
	classification: 'READ',
	displayName: 'Employee Terminated',
	description: 'Triggers when an employee is terminated in Workday.',
	aiMetadata: {
		description:
			'Fires for each worker whose termination is recorded in Workday after the trigger was enabled, detected by polling workers by termination date. Represents an employee offboarding event. Use to drive offboarding workflows (access revocation, notifications).',
	},
	props,
	sampleData: {
		id: '3aa5550b7fe348b98d7b5741afc65534',
		descriptor: 'Jane Doe',
		terminationDate: '2026-10-31',
		worker: {
			id: '3aa5550b7fe348b98d7b5741afc65534',
			descriptor: 'Jane Doe',
		},
		effectiveDate: '2026-10-31',
		primaryTerminationReason: {
			id: '8e0a2c4e6a8c4e0a9b1d3f5b7d9f1b3d',
			descriptor: 'Resignation',
		},
		dateAndTimeCompleted: '2026-10-14T09:00:00.000Z',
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
