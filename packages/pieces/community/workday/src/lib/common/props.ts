import {
	AppConnectionType,
	DropdownState,
	DynamicPropsValue,
	MarkdownVariant,
	Property,
} from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from './api';
import { workdayUtils } from './utils';

function module<R extends boolean>({
	required,
	displayName = 'Module',
	description = 'Area of Workday the object belongs to.',
}: PropParams<R>) {
	return Property.StaticDropdown({
		displayName,
		description,
		required,
		options: {
			disabled: false,
			options: MODULE_OPTIONS,
		},
	});
}

function source<R extends boolean>({
	required,
	displayName = 'Source',
	description = 'Which Workday API to use. Empty: REST.',
}: PropParams<R>) {
	return Property.StaticDropdown({
		displayName,
		description,
		required,
		defaultValue: 'wws',
		options: {
			disabled: false,
			options: [
				{ label: 'Workday Web Services (SOAP)', value: 'wws' },
				{ label: 'REST', value: 'rest' },
			],
		},
	});
}

function businessObject<R extends boolean>({
	required,
	displayName = 'Business Object',
	description,
	changeTrackingOnly = false,
}: PropParams<R> & { changeTrackingOnly?: boolean }) {
	return Property.DynamicProperties({
		displayName,
		description,
		required,
		refreshers: ['source', 'module'],
		auth: workdayAuth,
		props: async ({ source, module }): Promise<DynamicPropsValue> => {
			if (source === 'wws') {
				return {
					objectType: soapBusinessObjectType({ changeTrackingOnly }),
				};
			}
			if (typeof module !== 'string' || !module) {
				return {
					objectType: Property.ShortText({
						displayName: 'Business Object',
						description: 'Select a module first.',
						required: true,
					}),
					customPath: customBusinessObjectPath(),
					customService: customService(),
				};
			}
			return {
				objectType: businessObjectType({ module }),
				customPath: customBusinessObjectPath(),
				customService: customService(),
			};
		},
	});
}

function customObjectDefinition<R extends boolean>({
	required,
	displayName = 'Custom Object Definition',
	description = 'Its value is the definition alias, e.g. apTestInfo.',
}: PropParams<R>) {
	return Property.Dropdown({
		auth: workdayAuth,
		displayName,
		description,
		required,
		refreshers: [],
		options: async ({ auth }) => {
			if (!auth) {
				return disabledOptions({ placeholder: 'Connect your Workday account first.' });
			}
			if (auth.type === AppConnectionType.CUSTOM_AUTH) {
				return disabledOptions({ placeholder: 'Custom objects need the OAuth 2.0 connection.' });
			}
			const definitions = await workdayApi.listCustomObjectDefinitions({ auth });
			return {
				disabled: false,
				options: definitions.map((definition) => ({
					label: String(definition['name'] ?? definition['descriptor'] ?? definition['alias']),
					value: String(definition['alias']),
				})),
			};
		},
	});
}

function reportId<R extends boolean>({
	required,
	displayName = 'Report',
	description = "The report's JSON link, or owner/report_name.",
}: PropParams<R>) {
	return Property.ShortText({
		displayName,
		description,
		required,
		placeholder: 'lmcneil/PT_Workers',
	});
}

function reportParameters<R extends boolean>({
	required,
	displayName = 'Report Prompts',
	description = 'JSON keyed by prompt XML alias. Overrides prompts in a pasted link.',
}: PropParams<R>) {
	return Property.Json({ displayName, description, required });
}

function wqlQuery<R extends boolean>({
	required,
	displayName = 'WQL Query',
	description = 'Workday Query Language, similar to SQL.',
}: PropParams<R>) {
	return Property.LongText({
		displayName,
		description,
		required,
		placeholder: 'SELECT workdayID, fullName FROM allWorkers',
	});
}

function dateField<R extends boolean>({
	required,
	displayName = 'Date Field Name',
	description = 'Date column used to spot new rows.',
	defaultValue = 'lastFunctionallyUpdated',
}: PropParams<R> & { defaultValue?: string }) {
	return Property.ShortText({
		displayName,
		description,
		required,
		defaultValue,
	});
}

function requestBody<R extends boolean>({
	required,
	displayName = 'Request Body',
	description = 'Field names and values, as JSON.',
}: PropParams<R>) {
	return Property.Json({ displayName, description, required });
}

function connectionNotice({
	connection,
	withIds = false,
	extra,
}: {
	connection: 'isu' | 'oauth';
	withIds?: boolean;
	extra?: string;
}) {
	return infoNotice({
		paragraphs: [extra, withIds ? WORKDAY_ID_HELP : undefined, CONNECTION_HELP[connection]],
	});
}

function sourceNotice({ extra }: { extra?: string }) {
	return infoNotice({
		paragraphs: [
			extra,
			'**SOAP** covers more objects and needs Integration System User (ISU) credentials on the connection. **REST** needs the OAuth 2.0 connection and a module.',
		],
	});
}

function reportNotice({ extra }: { extra?: string }) {
	return infoNotice({
		paragraphs: [
			extra,
			'In Workday, open the report, choose **Actions** → **Web Service** → **View URLs** and copy the JSON link. **Enable As Web Service** must be ticked on the report.',
			'Prompts look like `{ "Start_Date": "2026-10-01" }`. Use a list to send several values.',
		],
	});
}

function approvalWarning({ effect }: { effect: string }) {
	return Property.MarkDown({
		value: `${effect} Workday completes the approval steps automatically.`,
		variant: MarkdownVariant.WARNING,
	});
}

function workdayId<R extends boolean>({
	required,
	displayName,
	description,
	width,
}: PropParams<R> & { displayName: string; width?: 'half' }) {
	return Property.ShortText({
		displayName,
		description,
		required,
		width,
		placeholder: '3aa5550b7fe348b98d7b5741afc65534',
	});
}

function dateText<R extends boolean>({
	required,
	displayName,
	description = 'Format: YYYY-MM-DD.',
	width,
}: PropParams<R> & { displayName: string; width?: 'half' }) {
	return Property.ShortText({
		displayName,
		description,
		required,
		width,
		placeholder: '2026-11-03',
	});
}

function infoNotice({ paragraphs }: { paragraphs: (string | undefined)[] }) {
	return Property.MarkDown({
		value: paragraphs.filter(Boolean).join('\n\n'),
		variant: MarkdownVariant.INFO,
	});
}

function businessObjectType({ module }: { module: string }) {
	const moduleObjects = workdayUtils.businessObjectsForModule({ module });
	return Property.StaticDropdown({
		displayName: 'Business Object',
		description: 'The kind of record to work with.',
		required: true,
		options: {
			disabled: false,
			options: [
				...moduleObjects.map((item) => ({
					label: item.label,
					value: item.value,
				})),
				{ label: 'Custom object', value: '__custom__' },
			],
		},
	});
}

function soapBusinessObjectType({ changeTrackingOnly }: { changeTrackingOnly: boolean }) {
	return Property.StaticDropdown({
		displayName: 'Business Object',
		description: changeTrackingOnly
			? 'Only objects whose changes Workday tracks are listed.'
			: 'The kind of record to work with.',
		required: true,
		options: {
			disabled: false,
			options: workdayUtils
				.soapObjects({ transactionLogOnly: changeTrackingOnly })
				.map((item) => ({ label: item.label, value: item.value })),
		},
	});
}

function customBusinessObjectPath() {
	return Property.ShortText({
		displayName: 'Custom Business Object Path',
		description: 'Required for Custom object. REST path, starting with /.',
		required: false,
		placeholder: '/jobPostings',
	});
}

function customService() {
	return Property.StaticDropdown({
		displayName: 'Custom API Service',
		description: 'Only for Custom object. Empty: Common (v1).',
		required: false,
		options: {
			disabled: false,
			options: [
				{ label: 'Common (v1)', value: 'v1' },
				{ label: 'Staffing (v6)', value: 'staffing/v6' },
				{ label: 'Recruiting (v4)', value: 'recruiting/v4' },
				{ label: 'Time Tracking (v7)', value: 'timeTracking/v7' },
				{ label: 'Expense Management', value: 'expense/v1' },
				{ label: 'Procurement (v5)', value: 'procurement/v5' },
				{ label: 'Accounts Payable (v1)', value: 'accountsPayable/v1' },
			],
		},
	});
}

function disabledOptions({ placeholder }: { placeholder: string }): DropdownState<never> {
	return { disabled: true, options: [], placeholder };
}

export const workdayProps = {
	source,
	module,
	businessObject,
	customObjectDefinition,
	reportId,
	reportParameters,
	wqlQuery,
	dateField,
	requestBody,
	connectionNotice,
	sourceNotice,
	reportNotice,
	approvalWarning,
	workdayId,
	dateText,
};

const MODULE_OPTIONS = [
	{ label: 'Recruiting', value: 'recruiting' },
	{ label: 'Onboarding', value: 'onboarding' },
	{ label: 'HR Services & Time Tracking', value: 'hr_services_time_tracking' },
];

const WORKDAY_ID_HELP =
	'Unless a field says otherwise, IDs here are Workday IDs (WIDs). To find one, open the record in Workday and choose **Related Actions** → **Integration IDs** → **View IDs**.';

const CONNECTION_HELP = {
	isu: 'Needs Integration System User (ISU) credentials on the connection.',
	oauth: 'Needs the OAuth 2.0 connection.',
};

export type PropParams<R extends boolean> = {
	required: R;
	displayName?: string;
	description?: string;
};
