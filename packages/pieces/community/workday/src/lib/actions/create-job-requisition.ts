import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const createJobRequisitionAction = createAction({
	auth: workdayAuth,
	name: 'create_job_requisition',
	classification: 'WRITE',
	displayName: 'Create Job Requisition',
	description: 'Creates a new job requisition in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Creates and auto-completes a job requisition under a supervisory organization (by WID) with a creation-reason WID, posting title, and number of openings, optionally setting job profile, location, recruiting-start, and target-hire dates. Use to open a new req before recruiting/hiring. Not idempotent: each call creates a separate requisition.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'job',
			display: 'section',
			label: 'Job',
			icon: 'file',
			props: ['approvalNotice', 'connectionNotice', 'jobPostingTitle', 'numberOfOpenings', 'reasonId'],
		},
		{
			key: 'placement',
			display: 'section',
			label: 'Placement',
			icon: 'users',
			props: ['supervisoryOrganizationId', 'jobProfileId', 'primaryLocationId'],
		},
		{
			key: 'worker_type',
			display: 'section',
			label: 'Worker type',
			icon: 'user',
			props: ['workerTypeId', 'workerSubTypeId'],
		},
		{
			key: 'dates',
			display: 'section',
			label: 'Dates',
			icon: 'calendar',
			props: ['recruitingStartDate', 'targetHireDate'],
		},
	],
	props: {
		approvalNotice: workdayProps.approvalWarning({
			effect: 'The requisition is submitted right away.',
		}),
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		jobPostingTitle: Property.ShortText({
			displayName: 'Job Posting Title',
			description: 'Shown on the job posting.',
			placeholder: 'Senior Accountant',
			required: true,
		}),
		numberOfOpenings: Property.Number({
			displayName: 'Number of Openings',
			description: 'Empty: 1.',
			required: false,
			defaultValue: 1,
		}),
		reasonId: Property.ShortText({
			displayName: 'Reason ID',
			description: 'A WID or a General_Event_Subcategory_ID from your tenant.',
			required: true,
		}),
		supervisoryOrganizationId: workdayProps.workdayId({
			displayName: 'Supervisory Organization ID',
			description: 'The organization the opening belongs to.',
			required: true,
		}),
		jobProfileId: workdayProps.workdayId({
			displayName: 'Job Profile ID',
			required: false,
		}),
		primaryLocationId: workdayProps.workdayId({
			displayName: 'Primary Location ID',
			description: 'Also used as the primary job posting location.',
			required: false,
		}),
		workerTypeId: Property.ShortText({
			displayName: 'Worker Type ID',
			description: 'A Worker_Type_ID. Needed when your tenant has no default.',
			placeholder: 'EE',
			required: false,
		}),
		workerSubTypeId: Property.ShortText({
			displayName: 'Worker Sub-Type ID',
			description: 'An Employee_Type_ID. Needed when your tenant has no default.',
			placeholder: 'Regular',
			required: false,
		}),
		recruitingStartDate: workdayProps.dateText({
			displayName: 'Recruiting Start',
			required: true,
			width: 'half',
		}),
		targetHireDate: workdayProps.dateText({
			displayName: 'Target Hire Date',
			required: true,
			width: 'half',
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.createJobRequisition({
			auth,
			supervisoryOrganizationId: propsValue.supervisoryOrganizationId,
			reasonId: propsValue.reasonId,
			jobPostingTitle: propsValue.jobPostingTitle,
			numberOfOpenings: propsValue.numberOfOpenings,
			jobProfileId: propsValue.jobProfileId,
			workerTypeId: propsValue.workerTypeId,
			workerSubTypeId: propsValue.workerSubTypeId,
			primaryLocationId: propsValue.primaryLocationId,
			recruitingStartDate: propsValue.recruitingStartDate,
			targetHireDate: propsValue.targetHireDate,
		});
	},
});
