import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const createTimeOffRequestAction = createAction({
	auth: workdayAuth,
	name: 'create_time_off_request',
	classification: 'WRITE',
	displayName: 'Create Time Off Request',
	description: 'Creates a new time off request in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Submits and auto-completes a time-off request for a worker (by WID) of a given time-off type, entering 8 requested hours for each day in the inclusive start-to-end date range, with an optional comment. Use to book vacation, sick, or other leave on a worker’s behalf. Not idempotent: each call enters a new time-off request.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'request',
			display: 'section',
			label: 'Request',
			icon: 'user',
			props: ['approvalNotice', 'connectionNotice', 'workerId', 'timeOffTypeId', 'comment'],
		},
		{
			key: 'dates_and_hours',
			display: 'section',
			label: 'Dates and hours',
			icon: 'calendar',
			props: ['startDate', 'endDate', 'hoursPerDay'],
		},
	],
	props: {
		approvalNotice: workdayProps.approvalWarning({
			effect: 'The time off is submitted right away.',
		}),
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		workerId: workdayProps.workdayId({
			displayName: 'Worker ID',
			description: 'The worker taking time off.',
			required: true,
		}),
		timeOffTypeId: Property.ShortText({
			displayName: 'Time Off Type ID',
			description: 'A Time_Off_Type_ID or a WID.',
			placeholder: 'Vacation_Hours',
			required: true,
		}),
		comment: Property.LongText({
			displayName: 'Comment',
			description: 'Added to each day of the request.',
			required: false,
		}),
		startDate: workdayProps.dateText({
			displayName: 'Start Date',
			required: true,
			width: 'half',
		}),
		endDate: workdayProps.dateText({
			displayName: 'End Date',
			required: true,
			width: 'half',
		}),
		hoursPerDay: Property.Number({
			displayName: 'Hours per Day',
			description: 'For each weekday in the range. Weekends are skipped. Empty: 8.',
			required: false,
			defaultValue: 8,
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.createTimeOffRequest({
			auth,
			workerId: propsValue.workerId,
			timeOffTypeId: propsValue.timeOffTypeId,
			startDate: propsValue.startDate,
			endDate: propsValue.endDate,
			comment: propsValue.comment,
			hoursPerDay: propsValue.hoursPerDay,
		});
	},
});
