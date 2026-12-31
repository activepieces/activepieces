import { createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const changeJobAction = createAction({
	auth: workdayAuth,
	name: 'change_job',
	classification: 'WRITE',
	displayName: 'Change Job',
	description: 'Changes the job for a worker in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			"Initiates and auto-completes a Change Job business process for an existing worker (by worker WID), effective on a given date with a reason WID, optionally moving them to a new job profile, supervisory organization, and/or position. Use to record a worker's transfer, promotion, or reorganization. Not idempotent: each call submits a new job-change event.",
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'job_change',
			display: 'section',
			label: 'Job change',
			icon: 'user',
			props: ['approvalNotice', 'connectionNotice', 'workerId', 'effectiveDate', 'reasonId'],
		},
		{
			key: 'new_job_details',
			display: 'section',
			label: 'New job details',
			icon: 'tag',
			props: ['jobProfileId', 'supervisoryOrganizationId', 'positionId'],
		},
	],
	props: {
		approvalNotice: workdayProps.approvalWarning({
			effect: 'The job change is completed right away and applies from the Effective Date.',
		}),
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		workerId: workdayProps.workdayId({
			displayName: 'Worker ID',
			description: 'The worker whose job changes.',
			required: true,
		}),
		effectiveDate: workdayProps.dateText({
			displayName: 'Effective Date',
			required: true,
		}),
		reasonId: workdayProps.workdayId({
			displayName: 'Reason ID',
			description: 'A job change reason from your tenant.',
			required: true,
		}),
		jobProfileId: workdayProps.workdayId({
			displayName: 'Job Profile ID',
			description: 'Only sent when filled in.',
			required: false,
		}),
		supervisoryOrganizationId: workdayProps.workdayId({
			displayName: 'Supervisory Organization ID',
			description: 'Only sent when filled in.',
			required: false,
		}),
		positionId: workdayProps.workdayId({
			displayName: 'Position ID',
			description: 'Only sent when filled in.',
			required: false,
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.changeJob({
			auth,
			workerId: propsValue.workerId,
			effectiveDate: propsValue.effectiveDate,
			reasonId: propsValue.reasonId,
			jobProfileId: propsValue.jobProfileId,
			supervisoryOrganizationId: propsValue.supervisoryOrganizationId,
			positionId: propsValue.positionId,
		});
	},
});
