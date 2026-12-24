import {
	DropdownOption,
	DynamicPropsValue,
	Property,
} from '@activepieces/pieces-framework';
import {
	AuthenticationType,
	httpClient,
	HttpMethod,
} from '@activepieces/pieces-common';
import { WorkflowResponse, HubspotProperty, HubspotFieldType, ListBlogsResponse } from './types';
import {
	DEFAULT_COMPANY_PROPERTIES,
	DEFAULT_CONTACT_PROPERTIES,
	DEFAULT_DEAL_PROPERTIES,
	DEFAULT_LINE_ITEM_PROPERTIES,
	DEFAULT_PRODUCT_PROPERTIES,
	DEFAULT_TICKET_PROPERTIES,
	DEFAULT_TASK_PROPERTIES,
	OBJECT_TYPE,
	STANDARD_OBJECT_TYPES,
} from './constants';
import { Client } from '@hubspot/api-client';
import { contactListMemberships, LISTS_API_PATH, LISTS_SEARCH_LIMITS } from './lists';
import { createHubspotClient } from './client';
import { getHubspotAccessToken, HubspotAuthValue, hubspotAuth } from '../auth';

const buildEmptyList = ({ placeholder }: { placeholder: string }) => {
	return {
		disabled: true,
		options: [],
		placeholder,
	};
};

export function getDefaultPropertiesForObject(objectType: OBJECT_TYPE): string[] {
	switch (objectType) {
		case OBJECT_TYPE.CONTACT:
			return DEFAULT_CONTACT_PROPERTIES;
		case OBJECT_TYPE.DEAL:
			return DEFAULT_DEAL_PROPERTIES;
		case OBJECT_TYPE.TICKET:
			return DEFAULT_TICKET_PROPERTIES;
		case OBJECT_TYPE.COMPANY:
			return DEFAULT_COMPANY_PROPERTIES;
		case OBJECT_TYPE.PRODUCT:
			return DEFAULT_PRODUCT_PROPERTIES;
		case OBJECT_TYPE.LINE_ITEM:
			return DEFAULT_LINE_ITEM_PROPERTIES;
		case OBJECT_TYPE.TASK:
			return DEFAULT_TASK_PROPERTIES;
		default:
			return [];
	}
}

async function fetchOwnersOptions(accessToken: string): Promise<DropdownOption<string>[]> {
	const client = new Client({ accessToken: accessToken });
	const limit = 100;
	const options: DropdownOption<string>[] = [];

	let after: string | undefined;
	do {
		const response = await client.crm.owners.ownersApi.getPage(undefined, after, limit);
		for (const owner of response.results)
			if (owner.email) {
				options.push({
					label: owner.email,
					value: owner.id,
				});
			}
		after = response.paging?.next?.after;
	} while (after);
	return options;
}

async function fetchUsersOptions(accessToken: string): Promise<DropdownOption<string>[]> {
	const client = new Client({ accessToken: accessToken });
	const limit = 100;
	const options: DropdownOption<string>[] = [];

	let after: string | undefined;
	do {
		const response = await client.settings.users.usersApi.getPage(limit, after);
		for (const user of response.results) {
			if (user.email) {
				options.push({
					label: user.email,
					value: user.id,
				});
			}
		}
		after = response.paging?.next?.after;
	} while (after);
	return options;
}

async function fetchTeamsOptions(accessToken: string): Promise<DropdownOption<string>[]> {
	const client = new Client({ accessToken: accessToken });
	const options: DropdownOption<string>[] = [];

	const response = await client.settings.users.teamsApi.getAll();
	for (const team of response.results) {
		if (team.name) {
			options.push({
				label: team.name,
				value: team.id,
			});
		}
	}
	return options;
}

async function fetchCurrenciesOptions(accessToken: string): Promise<DropdownOption<string>[]> {
	const options: DropdownOption<string>[] = [];

	const response = await httpClient.sendRequest<{
		results: Array<{ currencyCode: string; currencyName: string }>;
	}>({
		method: HttpMethod.GET,
		url: 'https://api.hubapi.com/settings/v3/currencies/codes',
		authentication: {
			type: AuthenticationType.BEARER_TOKEN,
			token: accessToken,
		},
	});
	for (const currency of response.body.results) {
		options.push({
			label: currency.currencyName,
			value: currency.currencyCode,
		});
	}
	return options;
}

// async function fetchBusinessUnitsOptions(accessToken: string): Promise<DropdownOption<string>[]> {
// 	const client = new Client({ accessToken: accessToken });
// 	const options: DropdownOption<string>[] = [];

// 	const response = await client.settings.businessUnits.businessUnitApi.getByUserID()
// 	for (const businessUnit of response.results) {
// 		if (businessUnit.name) {
// 			options.push({
// 				label: businessUnit.name,
// 				value: businessUnit.id,
// 			});
// 		}
// 	}
// 	return options;
// }

async function fetchOptionsOrNull(request: Promise<DropdownOption<string>[]>): Promise<DropdownOption<string>[] | null> {
	try {
		return await request;
	} catch (error) {
		if (getErrorStatus(error) === 403) {
			return null;
		}
		throw error;
	}
}

function getErrorStatus(error: unknown): number | undefined {
	if (typeof error !== 'object' || error === null) {
		return undefined;
	}
	if ('code' in error && typeof error.code === 'number') {
		return error.code;
	}
	if ('response' in error && typeof error.response === 'object' && error.response !== null && 'status' in error.response && typeof error.response.status === 'number') {
		return error.response.status;
	}
	return undefined;
}

function lookupFallbackProperty({ displayName, description, placeholder }: { displayName: string; description: string; placeholder?: string }) {
	return Property.ShortText({
		displayName,
		description,
		placeholder,
		required: false,
	});
}

async function createReferencedPropertyDefinition(
	property: HubspotProperty,
	propertyDisplayName: string,
	accessToken: string,
) {
	let options: DropdownOption<string>[] = [];

	switch (property.referencedObjectType) {
		case 'OWNER': {
			const ownerOptions = await fetchOptionsOrNull(fetchOwnersOptions(accessToken));
			if (ownerOptions === null) {
				return lookupFallbackProperty({ displayName: propertyDisplayName, description: 'HubSpot owner ID. The owner list could not be loaded with this connection.' });
			}
			options = ownerOptions;
			break;
		}
		default:
			return null;
	}

	return Property.StaticDropdown({
		displayName: propertyDisplayName,
		required: false,
		options: {
			disabled: false,
			options,
		},
	});
}

function createPropertyDefinition(property: HubspotProperty, propertyDisplayName: string) {
	switch (property.fieldType) {
		case HubspotFieldType.BooleanCheckBox:
			return Property.StaticDropdown({
				displayName: propertyDisplayName,
				required: false,
				defaultValue: null,
				options:{
					disabled:false,
					options:[
						{
							label:'Yes',
							value:'true'
						},
						{
							label:'No',
							value:'false'
						},
						{
							label:"Unanswered",
							value:''
						}
					]
				}
			});
		case HubspotFieldType.Date:
			return Property.DateTime({
				displayName: propertyDisplayName,
				description: property.type === 'date' ? 'Provide date in YYYY-MM-DD format' : '',
				required: false,
			});
		case HubspotFieldType.Number:
			return Property.Number({
				displayName: propertyDisplayName,
				required: false,
			});
		case HubspotFieldType.File:
			return Property.ShortText({
				displayName: propertyDisplayName,
				description: 'HubSpot file ID.',
				required: false,
			});
		case HubspotFieldType.PhoneNumber:
		case HubspotFieldType.Text:
			return Property.ShortText({
				displayName: propertyDisplayName,
				required: false,
			});
		case HubspotFieldType.TextArea:
		case HubspotFieldType.Html:
			return Property.LongText({
				displayName: propertyDisplayName,
				required: false,
			});
		case HubspotFieldType.CheckBox:
			return Property.StaticMultiSelectDropdown({
				displayName: propertyDisplayName,
				required: false,
				options: {
					disabled: false,
					options: property.options
						? property.options.map((option) => {
								return {
									label: option.label,
									value: option.value,
								};
						  })
						: [],
				},
			});
		case HubspotFieldType.Select:
		case HubspotFieldType.Radio:
			return Property.StaticDropdown({
				displayName: propertyDisplayName,
				required: false,
				options: {
					options: property.options
						? property.options.map((option) => {
								return {
									label: option.label,
									value: option.value,
								};
						  })
						: [],
				},
			});
		default:
			return null;
	}
}

async function retrieveObjectProperties(
	auth: HubspotAuthValue,
	objectType: string,
	excludedProperties: string[] = [],
) {
	const client = new Client({ accessToken: getHubspotAccessToken(auth) });

	// Fetch property groups
	const propertyGroups = await client.crm.properties.groupsApi.getAll(objectType);
	const groupLabels = propertyGroups.results.reduce((map, group) => {
		map[group.name] = group.label;
		return map;
	}, {} as Record<string, string>);

	// Fetch all properties for the given object type
	const allProperties = await client.crm.properties.coreApi.getAll(objectType);

	const props: DynamicPropsValue = {};

	for (const property of allProperties.results) {
		// skip read only properties
		if (
			excludedProperties.includes(property.name) ||
			property.modificationMetadata?.readOnlyValue ||
			property.hidden
		) {
			continue;
		}

		// create property name with property group name
		const propertyDisplayName = `${groupLabels[property.groupName] || ''}: ${property.label}`;

		if (property.referencedObjectType) {
			props[property.name] = await createReferencedPropertyDefinition(
				property,
				propertyDisplayName,
				getHubspotAccessToken(auth),
			);
			continue;
		}
		if (property.name === 'hs_shared_user_ids') {
			const userOptions = await fetchOptionsOrNull(fetchUsersOptions(getHubspotAccessToken(auth)));
			props[property.name] = userOptions === null ? lookupFallbackProperty({ displayName: propertyDisplayName, description: 'HubSpot user IDs, separated by semicolons. The user list could not be loaded.', placeholder: '123;456' }) : Property.StaticMultiSelectDropdown({
				displayName: propertyDisplayName,
				required: false,
				options: {
					disabled: false,
					options: userOptions,
				},
			});
			continue;
		}
		if (['hs_shared_team_ids', 'hs_attributed_team_ids'].includes(property.name)) {
			const teamOptions = await fetchOptionsOrNull(fetchTeamsOptions(getHubspotAccessToken(auth)));
			props[property.name] = teamOptions === null ? lookupFallbackProperty({ displayName: propertyDisplayName, description: 'HubSpot team IDs, separated by semicolons. The team list could not be loaded.', placeholder: '123;456' }) : Property.StaticMultiSelectDropdown({
				displayName: propertyDisplayName,
				required: false,
				options: {
					disabled: false,
					options: teamOptions,
				},
			});
			continue;
		}
		if (property.name === 'deal_currency_code') {
			const currencyOptions = await fetchOptionsOrNull(fetchCurrenciesOptions(getHubspotAccessToken(auth)));
			props[property.name] = currencyOptions === null ? lookupFallbackProperty({ displayName: propertyDisplayName, description: 'Three-letter currency code, for example USD. The currency list could not be loaded with this connection.' }) : Property.StaticDropdown({
				displayName: propertyDisplayName,
				required: false,
				options: {
					disabled: false,
					options: currencyOptions,
				},
			});
			continue;
		}
		if (property.name === 'hs_all_assigned_business_unit_ids') {
			// TO DO : Add business unit options
			// const businessUnitOptions = await fetchBusinessUnitsOptions(getHubspotAccessToken(authValue));
			// props[property.name] = Property.StaticMultiSelectDropdown({
			// 	displayName: propertyDisplayName,
			// 	required: false,
			// 	options: {
			// 		disabled: false,
			// 		options: businessUnitOptions,
			// 	},
			// });
			continue;
		}
		props[property.name] = createPropertyDefinition(property, propertyDisplayName);
	}
	// Remove null props
	return Object.fromEntries(Object.entries(props).filter(([_, prop]) => prop !== null));
}

export const standardObjectDynamicProperties = (objectType: string, excludedProperties: string[]) =>
	Property.DynamicProperties({
		auth: hubspotAuth,
		displayName: 'Object Properties',
		refreshers: [],
		required: false,
		props: async ({ auth }) => {
			if (!auth) return {};
			// Useful for Find actions
			// if (typeof createIfNotExists === "boolean" && createIfNotExists === false) {
			// 	return {};
			// }
			
			return await retrieveObjectProperties(auth, objectType, excludedProperties);
		},
	});

export const customObjectDynamicProperties = Property.DynamicProperties({
	auth: hubspotAuth,
	displayName: 'Object Properties',
	refreshers: ['customObjectType'],
	required: false,
	props: async ({ auth, customObjectType }) => {
		if (!auth) {
			return {};
		}
		if (!customObjectType) {
			throw new Error('Pick a Custom Object Type first.');
		}

		return await retrieveObjectProperties(auth, customObjectType as unknown as string);
	},
});

export const standardObjectPropertiesDropdown = (
	params: DropdownParams,
	includeDefaultProperties = false,
	isSingleSelect = false,
) => {
	const dropdownFunction = isSingleSelect ? Property.Dropdown : Property.MultiSelectDropdown;
	return dropdownFunction({
		auth: hubspotAuth,
		displayName: params.displayName,
		refreshers: [],
		required: params.required,
		description: params.description,
		advanced: params.advanced,
		options: async ({ auth }) => {
			if (!auth) {
				return buildEmptyList({
					placeholder: 'Please connect your account.',
				});
			}
			const client = new Client({ accessToken: getHubspotAccessToken(auth) });

			// Fetch all properties for the given object type
			const allProperties = await client.crm.properties.coreApi.getAll(params.objectType);

			const propertyGroups = await client.crm.properties.groupsApi.getAll(params.objectType);

			const groupLabels = propertyGroups.results.reduce((map, group) => {
				map[group.name] = group.label;
				return map;
			}, {} as Record<string, string>);

			const defaultProperties = includeDefaultProperties
				? []
				: getDefaultPropertiesForObject(params.objectType);

			// Filter and create options for properties that are not default
			const options: DropdownOption<string>[] = [];
			for (const property of allProperties.results) {
				if (!includeDefaultProperties && defaultProperties.includes(property.name)) {
					continue;
				}
				const propertyDisplayName = `${groupLabels[property.groupName] || ''}: ${property.label}`;
				options.push({
					label: propertyDisplayName,
					value: property.name,
				});
			}

			return {
				disabled: false,
				options,
			};
		},
	});
};

export const customObjectPropertiesDropdown = ({
	displayName,
	required,
	description,
	isSingleSelect = false,
	advanced = false,
}: CustomObjectPropertiesDropdownParams) =>
	Property.DynamicProperties({
		auth: hubspotAuth,
		displayName,
		refreshers: ['customObjectType'],
		required,
		advanced,
		props: async ({ auth, customObjectType }) => {
			if (!auth) {
				return {};
			}
			if (!customObjectType) {
				throw new Error('Pick a Custom Object Type first.');
			}

			const client = new Client({ accessToken: getHubspotAccessToken(auth) });

			// Fetch all properties for the given object type
			const allProperties = await client.crm.properties.coreApi.getAll(
				customObjectType as unknown as string,
			);

			const propertyGroups = await client.crm.properties.groupsApi.getAll(
				customObjectType as unknown as string,
			);

			const groupLabels = propertyGroups.results.reduce((map, group) => {
				map[group.name] = group.label;
				return map;
			}, {} as Record<string, string>);

			const options: DropdownOption<string>[] = [];
			for (const property of allProperties.results) {
				const propertyDisplayName = `${groupLabels[property.groupName] || ''}: ${property.label}`;
				options.push({
					label: propertyDisplayName,
					value: property.name,
				});
			}

			const props: DynamicPropsValue = {};
			const dropdownFunction = isSingleSelect
				? Property.StaticDropdown
				: Property.StaticMultiSelectDropdown;

			props['values'] = dropdownFunction({
				displayName,
				description,
				required,
				options: {
					disabled: false,
					options,
				},
			});
			return props;
		},
	});

export const workflowIdDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Workflow',
	description: 'Only workflows that are turned on are listed.',
	refreshers: [],
	required: true,
	options: async ({ auth }) => {
		if (!auth) {
			return buildEmptyList({
				placeholder: 'Please connect your account.',
			});
		}

		const token = getHubspotAccessToken(auth);
		const workflowsResponse = await httpClient.sendRequest<{
			workflows: WorkflowResponse[];
		}>({
			method: HttpMethod.GET,
			url: `https://api.hubapi.com/automation/v2/workflows`,
			authentication: {
				type: AuthenticationType.BEARER_TOKEN,
				token: token,
			},
		});
		const options: DropdownOption<number>[] = [];

		for (const workflow of workflowsResponse.body.workflows) {
			if (workflow.enabled) {
				options.push({
					label: workflow.name,
					value: workflow.id,
				});
			}
		}

		return {
			disabled: false,
			options,
		};
	},
});

export const pipelineDropdown = (params: DropdownParams) =>
	Property.Dropdown({
		auth: hubspotAuth,
		displayName: params.displayName,
		refreshers: [],
		required: params.required,
		description: params.description,
		options: async ({ auth }) => {
			if (!auth) {
				return buildEmptyList({
					placeholder: 'Please connect your account.',
				});
			}

			const client = new Client({ accessToken: getHubspotAccessToken(auth) });

			const pipelinesResponse = await client.crm.pipelines.pipelinesApi.getAll(params.objectType);

			const options = pipelinesResponse.results.map((pipeline) => {
				return {
					label: pipeline.label,
					value: pipeline.id,
				};
			});
			return {
				disabled: false,
				options,
			};
		},
	});

export const pipelineStageDropdown = (params: DropdownParams) =>
	Property.Dropdown({
		auth: hubspotAuth,
		displayName: params.displayName,
		refreshers: ['pipelineId'],
		required: params.required,
		description: params.description,
		options: async ({ auth, pipelineId }) => {
			if (!auth || !pipelineId) {
				return buildEmptyList({
					placeholder: 'Please select a pipeline first.',
				});
			}

			const client = new Client({ accessToken: getHubspotAccessToken(auth) });

			const pipelineStagesResponse = await client.crm.pipelines.pipelineStagesApi.getAll(
				params.objectType,
				pipelineId as string,
			);

			const options = pipelineStagesResponse.results.map((stage) => {
				return {
					label: stage.label,
					value: stage.id,
				};
			});

			return {
				disabled: false,
				options,
			};
		},
	});

export const productDropdown = (params: DropdownParams) =>
	Property.Dropdown({
		auth: hubspotAuth,
		displayName: params.displayName,
		refreshers: [],
		required: params.required,
		description: params.description,
		options: async ({ auth }) => {
			if (!auth) {
				return buildEmptyList({
					placeholder: 'Please connect your account.',
				});
			}

			const client = new Client({ accessToken: getHubspotAccessToken(auth) });

			const options: DropdownOption<string>[] = [];

			const limit = 100;
			let after: string | undefined;
			do {
				const response = await client.crm.products.basicApi.getPage(limit, after, ['name']);
				for (const product of response.results) {
					options.push({
						label: product.properties.name ?? product.id,
						value: product.id,
					});
				}

				after = response.paging?.next?.after;
			} while (after);

			return {
				disabled: false,
				options,
			};
		},
	});
export const customObjectDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Custom Object Type',
	refreshers: [],
	required: true,
	options: async ({ auth }) => {
		if (!auth) {
			return buildEmptyList({
				placeholder: 'Please connect your account.',
			});
		}

		const client = new Client({ accessToken: getHubspotAccessToken(auth) });

		const customObjectsResponse = await client.crm.schemas.coreApi.getAll();

		const options = customObjectsResponse.results.map((customObj) => {
			return {
				label: customObj.labels.plural ?? customObj.name,
				value: customObj.objectTypeId,
			};
		});

		return {
			disabled: false,
			options,
		};
	},
});

export const staticListsDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Contact List',
	description: 'Static contact lists; a text id is current, a number is an old v1 id.',
	refreshers: [],
	required: true,
	options: async ({ auth }) => {
		if (!auth) {
			return buildEmptyList({
				placeholder: 'Please connect your account.',
			});
		}

		const client = createHubspotClient(auth);
		const options: DropdownOption<string>[] = [];

		const deadline = Date.now() + LISTS_SEARCH_LIMITS.timeBudgetMs;
		let offset = 0;
		let pages = 0;
		let hasMore = true;
		while (hasMore && pages < LISTS_SEARCH_LIMITS.maxPages && Date.now() < deadline) {
			const response = await contactListMemberships.sendListsRequest<{
				hasMore?: boolean;
				lists?: Array<{ name?: string; listId?: string | number; objectTypeId?: string }>;
			}>({
				client,
				method: 'POST',
				path: `${LISTS_API_PATH}/search`,
				waitOnRateLimit: false,
				body: {
					count: LISTS_SEARCH_LIMITS.pageSize,
					offset,
					objectTypeId: contactListMemberships.contactObjectTypeId,
					processingTypes: ['MANUAL', 'SNAPSHOT'],
				},
			});
			if (!contactListMemberships.isSuccess(response)) {
				throw contactListMemberships.hubspotError({
					status: response.status,
					body: response.body,
					text: response.text,
					doing: 'searching lists',
				});
			}
			const lists = response.body?.lists ?? [];
			for (const list of lists) {
				if (!contactListMemberships.isContactList(list) || list.listId === undefined) {
					continue;
				}
				options.push({
					label: list.name ?? String(list.listId),
					value: contactListMemberships.toListOptionValue({ listId: list.listId }),
				});
			}
			pages += 1;
			offset += lists.length;
			hasMore = response.body?.hasMore === true && lists.length > 0;
		}

		return {
			disabled: false,
			options,
			placeholder: hasMore
				? 'Not every list is shown. To use another list, switch this field to a dynamic value and enter its list id as text.'
				: undefined,
		};
	},
});

export const fromObjectTypeAssociationDropdown = (params: DropdownParams) =>
	Property.Dropdown({
		auth: hubspotAuth,
		displayName: params.displayName,
		refreshers: [],
		required: params.required,
		description: params.description,
		options: async ({ auth }) => {
			if (!auth) {
				return buildEmptyList({
					placeholder: 'Please connect your account.',
				});
			}

			const client = new Client({ accessToken: getHubspotAccessToken(auth) });

			const customObjectsResponse = await client.crm.schemas.coreApi.getAll().catch((error: unknown) => {
				if (getErrorStatus(error) === 403) {
					return null;
				}
				throw error;
			});
			if (customObjectsResponse === null) {
				return {
					disabled: false,
					options: STANDARD_OBJECT_TYPES,
					placeholder: 'Custom object types could not be loaded with this connection; standard types are listed.',
				};
			}

			const options = customObjectsResponse.results.map((customObj) => {
				return {
					label: customObj.labels.plural ?? customObj.name,
					value: customObj.objectTypeId,
				};
			});
			return {
				disabled: false,
				options: [...STANDARD_OBJECT_TYPES, ...options],
			};
		},
	});

export const associationTypeDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Association Type',
	refreshers: ['fromObjectType', 'toObjectType'],
	required: true,
	options: async ({ auth, fromObjectType, toObjectType }) => {
		if (!auth) {
			return buildEmptyList({
				placeholder: 'Please connect your account.',
			});
		}

		const client = new Client({ accessToken: getHubspotAccessToken(auth) });
		const associationLabels = await client.crm.associations.v4.schema.definitionsApi.getAll(
			fromObjectType as string,
			toObjectType as string,
		);

		const options = associationLabels.results.map((associationLabel) => {
			return {
				label: associationLabel.label ?? `${fromObjectType}_to_${toObjectType}`,
				value: associationLabel.typeId,
			};
		});

		return {
			disabled: false,
			options,
		};
	},
});


const TO_RECORDS_PAGE_SIZE = 100;

const TO_RECORD_LABEL_PROPERTY: Record<string, string> = {
	[OBJECT_TYPE.CONTACT]: 'email',
	contacts: 'email',
	[OBJECT_TYPE.COMPANY]: 'name',
	companies: 'name',
	[OBJECT_TYPE.DEAL]: 'dealname',
	deals: 'dealname',
	[OBJECT_TYPE.TICKET]: 'subject',
	tickets: 'subject',
	[OBJECT_TYPE.LINE_ITEM]: 'name',
	line_items: 'name',
	products: 'name',
	leads: 'hs_lead_name',
	tasks: 'hs_task_subject',
	calls: 'hs_call_title',
	meetings: 'hs_meeting_title',
	emails: 'hs_email_subject',
};

export const toObjectIdsDropdown = (params: DropdownParams) =>
	Property.MultiSelectDropdown({
		auth: hubspotAuth,
		displayName: params.displayName,
		description: params.description,
		refreshers: ['toObjectType'],
		refreshOnSearch: true,
		required: params.required,
		options: async ({ auth, toObjectType }, { searchValue }) => {
			if (!auth) {
				return buildEmptyList({
					placeholder: 'Please connect your account.',
				});
			}

			if (typeof toObjectType !== 'string' || toObjectType === '') {
				return buildEmptyList({
					placeholder: 'Please select an object type first.',
				});
			}

			const client = new Client({ accessToken: getHubspotAccessToken(auth) });
			const labelName = TO_RECORD_LABEL_PROPERTY[toObjectType];
			const labelProperties = labelName ? [labelName] : undefined;
			const toOption = (object: { id: string; properties: Record<string, string | null> }): DropdownOption<string> => ({
				label: (labelName ? object.properties[labelName] : undefined) || object.id,
				value: object.id,
			});
			const term = typeof searchValue === 'string' ? searchValue.trim() : '';

			const listed = term === ''
				? await listAllRecords({ client, objectType: toObjectType, properties: labelProperties })
				: await searchRecords({ client, objectType: toObjectType, term, properties: labelProperties });
			const options = listed.map(toOption);
			if (/^\d+$/.test(term) && !options.some((option) => option.value === term)) {
				const [typed] = await readRecords({ client, objectType: toObjectType, ids: [term], properties: labelProperties });
				if (typed) {
					options.unshift(toOption(typed));
				}
			}

			return {
				disabled: false,
				options,
			};
		},
	});

async function listAllRecords({ client, objectType, properties }: { client: Client; objectType: string; properties?: string[] }) {
	const records: { id: string; properties: Record<string, string | null> }[] = [];
	let after: string | undefined;
	do {
		const response = await client.crm.objects.basicApi.getPage(objectType, TO_RECORDS_PAGE_SIZE, after, properties);
		records.push(...response.results);
		after = response.paging?.next?.after;
	} while (after);
	return records;
}

async function searchRecords({ client, objectType, term, properties }: { client: Client; objectType: string; term: string; properties?: string[] }) {
	try {
		const response = await client.crm.objects.searchApi.doSearch(objectType, { query: term, limit: TO_RECORDS_PAGE_SIZE, properties: properties ?? [], filterGroups: [], sorts: [], after: '0' });
		return response.results;
	} catch (error) {
		if ([400, 404].includes(getErrorStatus(error) ?? 0)) {
			return [];
		}
		throw error;
	}
}

async function readRecords({ client, objectType, ids, properties }: { client: Client; objectType: string; ids: string[]; properties?: string[] }) {
	const records: { id: string; properties: Record<string, string | null> }[] = [];
	for (let start = 0; start < ids.length; start += TO_RECORDS_PAGE_SIZE) {
		try {
			const response = await client.crm.objects.batchApi.read(objectType, {
				inputs: ids.slice(start, start + TO_RECORDS_PAGE_SIZE).map((id) => ({ id })),
				properties: properties ?? [],
				propertiesWithHistory: [],
			});
			records.push(...response.results);
		} catch (error) {
			if (![400, 404].includes(getErrorStatus(error) ?? 0)) {
				throw error;
			}
		}
	}
	return records;
}

export const formDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Form',
	refreshers: [],
	required: true,
	options: async ({ auth }) => {
		if (!auth) {
			return buildEmptyList({
				placeholder: 'Please connect your account.',
			});
		}

		const client = new Client({ accessToken: getHubspotAccessToken(auth) });

		const limit = 100;
		const options: DropdownOption<string>[] = [];

		let after: string | undefined;
		do {
			const response = await client.marketing.forms.formsApi.getPage(after, limit);
			for (const form of response.results) {
				options.push({
					label: form.name,
					value: form.id,
				});
			}
			after = response.paging?.next?.after;
		} while (after);

		return {
			disabled: false,
			options,
		};
	},
});

export const blogUrlDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Blog URL',
	refreshers: [],
	required: true,
	options: async ({ auth }) => {
		if (!auth) {
			return { disabled: true, options: [], placeholder: 'Please connect your account.' };
		}


		const options: DropdownOption<string>[] = [];
		let offset = 0;
		let total = 0;
		do {
			const response = await httpClient.sendRequest<ListBlogsResponse>({
				method: HttpMethod.GET,
				url: 'https://api.hubapi.com/content/api/v2/blogs',
				authentication: { type: AuthenticationType.BEARER_TOKEN, token: getHubspotAccessToken(auth) },
				queryParams: {
					limit: '100',
					offset: String(offset),
				},
			});
			const { objects } = response.body;
			if (objects.length === 0) {
				break;
			}
			for (const blog of objects) {
				options.push({
					label: blog.absolute_url,
					value: blog.id.toString(),
				});
			}
			offset += objects.length;
			total = response.body.total;
		} while (offset < total);

		return {
			disabled: false,
			options,
		};
	},
});

export const blogAuthorDropdown = Property.Dropdown({
	auth: hubspotAuth,
	displayName: 'Blog Author',
	refreshers: [],
	required: true,
	options: async ({ auth }) => {
		if (!auth) {
			return { disabled: true, options: [], placeholder: 'Please connect your account.' };
		}

		const client = new Client({ accessToken: getHubspotAccessToken(auth) });

		const options: DropdownOption<string>[] = [];

		let after: string | undefined;
		do {
			const response = await client.cms.blogs.authors.blogAuthorsApi.getPage(
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				undefined,
				after,
				100,
			);
			for (const author of response.results) {
				options.push({
					label: author.name,
					value: author.id,
				});
			}

			after = response.paging?.next?.after;
		} while (after);

		return {
			disabled: false,
			options,
		};
	},
});

type DropdownParams = {
	objectType: OBJECT_TYPE;
	displayName: string;
	required: boolean;
	description?: string;
	advanced?: boolean;
};

type CustomObjectPropertiesDropdownParams = {
	displayName: string;
	required: boolean;
	description?: string;
	isSingleSelect?: boolean;
	advanced?: boolean;
};

export const 	pageType=Property.StaticDropdown({
	displayName:'Page Type',
	required:true,
	defaultValue:'landing_page',
	display:'cards',
	options:{
		disabled:false,
		options:[
			{
				label:'Landing Page',
				value:'landing_page',
				description:'For a campaign',
				icon:'tag'
			},
			{
				label:'Site Page',
				value:'site_page',
				description:'Part of your site',
				icon:'file'
			}
		]
	}
})