import { HttpMethod } from '@activepieces/pieces-common';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';
import { workdayUtils } from '../common/utils';

const SOAP_SERVICES = [
	'Absence_Management',
	'Benefits_Administration',
	'Cash_Management',
	'Compensation',
	'Compensation_Review',
	'Financial_Management',
	'Human_Resources',
	'Identity_Management',
	'Integrations',
	'Learning',
	'Payroll',
	'Payroll_Interface',
	'Performance_Management',
	'Recruiting',
	'Resource_Management',
	'Revenue_Management',
	'Staffing',
	'Talent',
	'Time_Tracking',
	'Workforce_Planning',
];

export const callOperationAction = createAction({
	auth: workdayAuth,
	name: 'call_operation',
	classification: 'WRITE',
	displayName: 'Call Operation',
	description: 'Calls a Workday REST sub-resource or SOAP operation (e.g. approve, close, submit).',
	audience: 'both',
	aiMetadata: {
		description:
			'Invokes a Workday operation that has no dedicated action, in one of two modes: a REST sub-resource call (POST, PUT, or PATCH against a business-object path such as /cases/{id}/reopen) or a raw SOAP operation against a named web service such as Staffing. Use as the escape hatch for verbs like approve, close, or submit, and prefer the specific action (e.g. Approve Task, Update Business Object) whenever one exists. Requires the operation name, plus the SOAP service name when running in SOAP mode. Not idempotent: each call submits the operation as a fresh event.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'operation',
			display: 'section',
			label: 'Operation',
			icon: 'send',
			props: ['operationNotice', 'operationType', 'operationName'],
		},
		{
			key: 'rest_request',
			display: 'section',
			label: 'REST request',
			icon: 'code',
			props: ['module', 'businessObject', 'httpMethod', 'body'],
		},
		{
			key: 'soap_request',
			display: 'section',
			label: 'SOAP request',
			icon: 'code',
			props: ['soapService', 'soapBody'],
		},
	],
	props: {
		operationNotice: Property.MarkDown({
			value:
				'Choose **REST** or **SOAP**, then fill in that section. **Module** and **Business Object** are always required, but only REST uses them.\n\nREST needs the OAuth 2.0 connection. SOAP needs Integration System User (ISU) credentials on the connection.',
			variant: MarkdownVariant.INFO,
		}),
		operationType: Property.StaticDropdown({
			displayName: 'Operation Type',
			required: true,
			defaultValue: 'rest',
			display: 'cards',
			options: {
				disabled: false,
				options: [
					{ label: 'REST', value: 'rest', description: 'Object path', icon: 'send' },
					{ label: 'SOAP', value: 'soap', description: 'Web service', icon: 'code' },
				],
			},
		}),
		operationName: Property.ShortText({
			displayName: 'Operation Name',
			description: 'REST path, or the SOAP operation when SOAP Body is empty.',
			placeholder: '/cases/{id}/reopen',
			required: true,
		}),
		module: workdayProps.module({ required: true }),
		businessObject: workdayProps.businessObject({ required: true }),
		httpMethod: Property.StaticDropdown<HttpMethod, false>({
			displayName: 'HTTP Method',
			required: false,
			defaultValue: HttpMethod.POST,
			options: {
				disabled: false,
				options: [
					{ label: 'POST', value: HttpMethod.POST },
					{ label: 'PUT', value: HttpMethod.PUT },
					{ label: 'PATCH', value: HttpMethod.PATCH },
				],
			},
		}),
		body: Property.Json({
			displayName: 'Request Body',
			description: 'Sent as JSON.',
			required: false,
		}),
		soapService: Property.StaticDropdown({
			displayName: 'SOAP Service',
			description: 'Required for SOAP.',
			required: false,
			options: {
				disabled: false,
				options: SOAP_SERVICES.map((service) => ({
					label: service.replace(/_/g, ' '),
					value: service,
				})),
			},
		}),
		soapBody: Property.LongText({
			displayName: 'SOAP Body',
			description: 'Operation XML. When filled in, Operation Name is ignored.',
			required: false,
		}),
		soapVersion: Property.ShortText({
			displayName: 'SOAP Version',
			description: 'Only for SOAP. Empty: the version on the connection.',
			placeholder: 'v47.0',
			required: false,
			advanced: true,
		}),
	},
	async run({ auth, propsValue }) {
		if (propsValue.operationType === 'soap') {
			if (!propsValue.soapService) {
				throw new Error('SOAP Service is required for SOAP operations.');
			}
			const xml =
				propsValue.soapBody && propsValue.soapBody.trim().length > 0
					? propsValue.soapBody
					: `<bsvc:${propsValue.operationName} xmlns:bsvc="urn:com.workday/bsvc"/>`;
			const result = await workdayApi.callSoapOperation({
				auth,
				service: propsValue.soapService,
				operationXml: xml,
				version: propsValue.soapVersion,
			});
			return workdayUtils.flattenRecord({ value: result });
		}

		const config = workdayUtils.resolveBusinessObject({
			module: propsValue.module,
			selection: propsValue.businessObject,
		});
		const path = propsValue.operationName.startsWith('/')
			? propsValue.operationName
			: `${config.path}/${propsValue.operationName}`;
		const body =
			propsValue.body && typeof propsValue.body === 'object' ? propsValue.body : undefined;

		const result = await workdayApi.callRestOperation({
			auth,
			method: propsValue.httpMethod ?? HttpMethod.POST,
			path,
			body,
			service: config.service,
		});
		return workdayUtils.flattenRecord({ value: result });
	},
});
