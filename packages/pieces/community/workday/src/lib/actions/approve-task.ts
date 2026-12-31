import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const approveTaskAction = createAction({
	auth: workdayAuth,
	name: 'approve_task',
	classification: 'WRITE',
	displayName: 'Approve Task',
	description: 'Approves an inbox task in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Approves a pending Workday business-process inbox task, identified by its task WID, optionally attaching an approval comment. Use to advance an awaiting-approval step (e.g. a time-off or hiring request) once a decision is made. Not idempotent: it submits an approval event each call and the task can only be approved once.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'approval',
			display: 'section',
			label: 'Approval',
			icon: 'inbox',
			props: ['connectionNotice', 'taskId', 'comment'],
		},
	],
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu' }),
		taskId: workdayProps.workdayId({
			displayName: 'Task ID',
			description: 'Workday ID of the task, e.g. from the New Inbox Task trigger.',
			required: true,
		}),
		comment: Property.LongText({
			displayName: 'Comment',
			description: 'Saved with the approval in Workday.',
			required: false,
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.approveTask({
			auth,
			taskId: propsValue.taskId,
			comment: propsValue.comment,
		});
	},
});
