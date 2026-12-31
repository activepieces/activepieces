import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

const DEFAULT_HIRE_REASON_ID = 'Hire_Employee_Hire_Employee_New_Hire';
const DEFAULT_EMPLOYEE_TYPE_ID = 'Regular';

export const hireEmployeeAction = createAction({
	auth: workdayAuth,
	name: 'hire_employee',
	classification: 'WRITE',
	displayName: 'Hire Employee',
	description: 'Creates a new worker (hire) in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Initiates and auto-completes a Hire Employee business process, converting an existing applicant/pre-hire (by WID) into a worker effective on a hire date, optionally filling a specific position. Use after a pre-hire record exists to formally hire the candidate. Not idempotent: each call submits a new hire event.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'new_hire',
			display: 'section',
			label: 'New hire',
			icon: 'user',
			props: ['approvalNotice', 'connectionNotice', 'applicantId', 'hireDate'],
		},
		{
			key: 'position',
			display: 'section',
			label: 'Position',
			icon: 'tag',
			props: ['jobProfileId', 'supervisoryOrganizationId', 'positionId'],
		},
		{
			key: 'reason_and_type',
			display: 'section',
			label: 'Reason and type',
			icon: 'sliders',
			props: ['hireReasonId', 'employeeTypeId'],
		},
	],
	props: {
		approvalNotice: workdayProps.approvalWarning({
			effect: 'The hire is completed right away and applies from the Hire Date.',
		}),
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		applicantId: workdayProps.workdayId({
			required: true,
			displayName: 'Applicant / Pre-Hire ID',
			description: 'From Create Pre-Hire, or the applicant in Workday.',
		}),
		hireDate: workdayProps.dateText({
			required: true,
			displayName: 'Hire Date',
			description: 'Also the first day of work. Format: YYYY-MM-DD.',
		}),
		jobProfileId: workdayProps.workdayId({
			required: false,
			displayName: 'Job Profile ID',
			description: 'Only sent when filled in.',
		}),
		supervisoryOrganizationId: workdayProps.workdayId({
			required: false,
			displayName: 'Supervisory Organization ID',
			description: 'Only sent when filled in.',
		}),
		positionId: workdayProps.workdayId({
			required: false,
			displayName: 'Position ID',
			description: 'Only sent when filled in.',
		}),
		hireReasonId: Property.ShortText({
			displayName: 'Hire Reason ID',
			description: 'A General_Event_Subcategory_ID. Empty: the standard new hire reason.',
			required: false,
			defaultValue: DEFAULT_HIRE_REASON_ID,
		}),
		employeeTypeId: Property.ShortText({
			displayName: 'Employee Type ID',
			description: 'An Employee_Type_ID. Empty: Regular.',
			required: false,
			defaultValue: DEFAULT_EMPLOYEE_TYPE_ID,
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.hireEmployee({
			auth,
			applicantId: propsValue.applicantId,
			hireDate: propsValue.hireDate,
			positionId: propsValue.positionId,
			supervisoryOrganizationId: propsValue.supervisoryOrganizationId,
			jobProfileId: propsValue.jobProfileId,
			hireReasonId: propsValue.hireReasonId || DEFAULT_HIRE_REASON_ID,
			employeeTypeId: propsValue.employeeTypeId || DEFAULT_EMPLOYEE_TYPE_ID,
		});
	},
});
