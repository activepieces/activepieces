import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const createWorkerTimeBlockAction = createAction({
	auth: workdayAuth,
	name: 'create_worker_time_block',
	classification: 'WRITE',
	displayName: 'Create Worker Time Block',
	description: 'Creates a new worker time block in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Reports a time block for a worker (by WID) on a given date with a quantity of hours, optionally tagged with a time-entry-code WID and a comment. Use to log hours worked into Workday Time Tracking. Not idempotent: each call appends another reported time block.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'time_worked',
			display: 'section',
			label: 'Time worked',
			icon: 'calendar',
			props: ['connectionNotice', 'workerId', 'date', 'hours'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Details',
			icon: 'tag',
			props: ['timeTypeId', 'comment'],
		},
	],
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		workerId: workdayProps.workdayId({
			displayName: 'Worker ID',
			description: 'The worker who did the hours.',
			required: true,
		}),
		date: workdayProps.dateText({
			displayName: 'Date',
			required: true,
			width: 'half',
		}),
		hours: Property.Number({
			displayName: 'Hours',
			description: 'Hours worked that day.',
			required: true,
			width: 'half',
		}),
		timeTypeId: workdayProps.workdayId({
			displayName: 'Time Type ID',
			description: 'WID of the time entry code.',
			required: false,
		}),
		comment: Property.LongText({
			displayName: 'Comment',
			description: 'Saved on the time block.',
			required: false,
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.createWorkerTimeBlock({
			auth,
			workerId: propsValue.workerId,
			date: propsValue.date,
			hours: propsValue.hours,
			timeTypeId: propsValue.timeTypeId,
			comment: propsValue.comment,
		});
	},
});
