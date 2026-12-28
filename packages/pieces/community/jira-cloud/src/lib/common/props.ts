import {
	getIssueTypes,
	getProjects,
	getUsers,
	USERS_PAGE_SIZE,
	jiraApiCall,
	jiraPaginatedApiCall,
	sendJiraRequest,
} from '.';
import { DropdownOption, Property } from '@activepieces/pieces-framework';
import { JiraAuth, jiraCloudAuth } from '../../auth';
import { HttpMethod } from '@activepieces/pieces-common';
import { IssueFieldMetaData, IssueTypeMetadata, JiraUser } from './types';
import { isNil } from '@activepieces/pieces-framework';
import dayjs from 'dayjs';
import { uniqueFieldNames } from './index';

export function getProjectIdDropdown(data?: DropdownParams) {
	return Property.Dropdown({
		auth: jiraCloudAuth,
		displayName: data?.displayName ?? 'Project',
		description: data?.description,
		required: data?.required ?? true,
		refreshers: data?.refreshers ?? [],
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please connect your account first',
				};
			}

			const projects = await getProjects(auth as JiraAuth);
			return {
				options: projects.map((project) => {
					return {
						label: project.name,
						value: project.id,
					};
				}),
			};
		},
	});
}

export function getIssueIdDropdown(data?: DropdownParams) {
	return Property.Dropdown({
		auth: jiraCloudAuth,
		displayName: data?.displayName ?? 'Issue',
		description: data?.description,
		required: data?.required ?? true,
		refreshers: data?.refreshers ?? [],
		refreshOnSearch: true,
		options: async ({ auth, projectId }, { searchValue }) => {
			if (!auth || !projectId) {
				return {
					disabled: true,
					options: [],
					placeholder: auth ? 'Select a project first' : 'Please connect your account first',
				};
			}
			return {
				disabled: false,
				options: await searchIssueOptions({
					auth: auth as JiraAuth,
					scopeJql: `project = "${projectId}"`,
					searchValue,
				}),
			};
		},
	});
}

export function getIssueTypeIdDropdown(data?: DropdownParams) {
	return Property.Dropdown({
		auth: jiraCloudAuth,
		displayName: data?.displayName ?? 'Issue Type',
		description: data?.description,
		required: data?.required ?? true,
		refreshers: data?.refreshers ?? ['projectId'],
		options: async ({ auth, projectId }) => {
			if (!auth || !projectId) {
				return {
					options: [],
				};
			}

			const issueTypes = await getIssueTypes({
				auth: auth as JiraAuth,
				projectId: projectId as string,
			});
			return {
				options: issueTypes.map((issueType) => {
					return {
						label: issueType.name,
						value: issueType.id,
					};
				}),
			};
		},
	});
}

export function getUsersDropdown(data?: DropdownParams) {
	return Property.Dropdown({
		auth: jiraCloudAuth,
		displayName: data?.displayName ?? 'User',
		description: data?.description,
		required: data?.required ?? true,
		refreshers: data?.refreshers ?? [],
		refreshOnSearch: true,
		options: async ({ auth }, { searchValue }) => {
			if (!auth) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please connect your account first',
				};
			}

			const users = await getUsers({ auth: auth as JiraAuth, query: searchValue });
			return {
				options: toUserOptions({ users }),
			};
		},
	});
}

export interface DropdownParams {
	required?: boolean;
	refreshers?: string[];
	displayName?: string;
	description?: string;
}

export interface SearchIssuesResponse {
	nextPageToken?:string,
	isLast: boolean;
	issues: Array<{
		id: string;
		key: string;
		fields: {
			summary: string;
		};
	}>;
}

async function fetchGroupsOptions(auth: JiraAuth): Promise<DropdownOption<string>[]> {
	const response = await jiraApiCall<{
		groups: Array<{ groupId: string; name: string }>;
	}>({
		auth,
		method: HttpMethod.GET,
		resourceUri: `/groups/picker`,
	});

	const options: DropdownOption<string>[] = [];
	for (const group of response.groups) {
		options.push({
			value: group.groupId,
			label: group.name,
		});
	}

	return options;
}

async function fetchProjectVersionsOptions(
	auth: JiraAuth,
	projectId: string,
): Promise<DropdownOption<string>[]> {
	const response = await jiraApiCall<Array<{ id: string; name: string }>>({
		auth,
		method: HttpMethod.GET,
		resourceUri: `/project/${projectId}/versions`,
	});

	const options: DropdownOption<string>[] = [];
	for (const version of response) {
		options.push({
			value: version.id,
			label: version.name,
		});
	}

	return options;
}

export function lazyUserFieldOptions({ auth }: { auth: JiraAuth }): () => Promise<UserFieldOptions> {
	let pending: Promise<UserFieldOptions> | undefined;
	return () => {
		pending = pending ?? fetchUserFieldOptions({ auth });
		return pending;
	};
}

async function fetchUserFieldOptions({ auth }: { auth: JiraAuth }): Promise<UserFieldOptions> {
	const users = await getUsers({ auth });
	return {
		options: toUserOptions({ users }),
		cutOff: users.length >= USERS_PAGE_SIZE,
	};
}

function toUserOptions({ users }: { users: JiraUser[] }): DropdownOption<string>[] {
	return users
		.filter((user) => user.accountType === 'atlassian')
		.map((user) => ({
			label: user.displayName,
			value: user.accountId,
		}));
}

export const issueTypeIdProp = (displayName: string, required = true) =>
	Property.Dropdown({
		auth: jiraCloudAuth,
		displayName,
		refreshers: ['projectId'],
		required,
		options: async ({ auth, projectId }) => {
			if (!auth || !projectId) {
				return {
					disabled: true,
					options: [],
					placeholder: auth ? 'Select a project first' : 'Please connect your account first',
				};
			}

			const authValue = auth as JiraAuth;
			const response = await jiraPaginatedApiCall<IssueTypeMetadata, 'issueTypes'>({
				auth: authValue,
				resourceUri: `/issue/createmeta/${projectId}/issuetypes`,
				propertyName: 'issueTypes',
				method: HttpMethod.GET,
			});

			const options: DropdownOption<string>[] = [];

			for (const issueType of response) {
				options.push({
					value: issueType.id,
					label: issueType.name,
				});
			}

			return {
				disabled: false,
				options,
			};
		},
	});

export const issueLinkTypeIdProp = (displayName: string, required = true) =>
	Property.Dropdown({
		auth: jiraCloudAuth,
		displayName,
		refreshers: [],
		required,
		options: async ({ auth }) => {
			if (!auth) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please connect your account first',
				};
			}

			const authValue = auth as JiraAuth;
			const response = await jiraApiCall<{ issueLinkTypes: Array<{ id: string; inward: string }> }>({
				auth: authValue,
				resourceUri: `/issueLinkType`,
				method: HttpMethod.GET,
			});

			const options: DropdownOption<string>[] = [];

			for (const linkType of response.issueLinkTypes) {
				options.push({
					value: linkType.id,
					label: linkType.inward,
				});
			}

			return {
				disabled: false,
				options,
			};
		},
	});

export const issueIdOrKeyProp = (displayName: string, required = true) =>
	Property.Dropdown({
		auth: jiraCloudAuth,
		displayName,
		refreshers: [],
		refreshOnSearch: true,
		required,
		options: async ({ auth }, { searchValue }) => {
			if (!auth) {
				return {
					disabled: true,
					options: [],
					placeholder: 'Please connect your account first',
				};
			}
			return {
				disabled: false,
				options: await searchIssueOptions({ auth: auth as JiraAuth, searchValue }),
			};
		},
	});

export const issueStatusIdProp = (displayName: string, required = true) =>
	Property.Dropdown({
		auth: jiraCloudAuth,
		displayName,
		refreshers: ['issueId'],
		required,
		options: async ({ auth, issueId }) => {
			if (!auth || !issueId) {
				return {
					disabled: true,
					options: [],
					placeholder: auth ? 'Select an issue first' : 'Please connect your account first',
				};
			}

			const authValue = auth as JiraAuth;
			const response = await jiraApiCall<{ transitions: Array<{ id: string; name: string }> }>({
				auth: authValue,
				method: HttpMethod.GET,
				resourceUri: `/issue/${issueId}/transitions`,
			});

			const options: DropdownOption<string>[] = [];

			for (const status of response.transitions ?? []) {
				options.push({
					value: status.id,
					label: status.name,
				});
			}

			return {
				disabled: false,
				options,
			};
		},
	});

export async function createPropertyDefinition({
	auth,
	field,
	isRequired = false,
	userFieldOptions,
}: {
	auth: JiraAuth;
	field: IssueFieldMetaData;
	isRequired?: boolean;
	userFieldOptions: () => Promise<UserFieldOptions>;
}) {
	// Determine if the field is an array type
	const isArray = field.schema.type === 'array';
	const fieldType = isArray ? field.schema.items : field.schema.type;

	switch (fieldType) {
		case 'user': {
			const { options: userOptions, cutOff } = await userFieldOptions();
			const description = cutOff ? USERS_CUT_OFF_HINT : undefined;
			return isArray
				? Property.StaticMultiSelectDropdown({
						displayName: field.name,
						description,
						required: isRequired,
						options: { disabled: false, options: userOptions },
				  })
				: Property.StaticDropdown({
						displayName: field.name,
						description,
						required: isRequired,
						options: { disabled: false, options: userOptions },
				  });
		}
		case 'group': {
			const groupOptions = await fetchGroupsOptions(auth);
			return isArray
				? Property.StaticMultiSelectDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: groupOptions },
				  })
				: Property.StaticDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: groupOptions },
				  });
		}
		case 'version': {
			const versionOptions = field.allowedValues
				? field.allowedValues.map((option) => ({
						label: option.name,
						value: option.id,
				  }))
				: [];
			return isArray
				? Property.StaticMultiSelectDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: versionOptions },
				  })
				: Property.StaticDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: versionOptions },
				  });
		}
		case 'priority': {
			const priorityOptions = field.allowedValues
				? field.allowedValues.map((option) => ({
						label: option.name,
						value: option.id,
				  }))
				: [];

			return Property.StaticDropdown({
				displayName: field.name,
				required: isRequired,
				options: { disabled: false, options: priorityOptions },
			});
		}
		case 'component': {
			const componentOptions = field.allowedValues
				? field.allowedValues.map((option) => ({
						label: option.name,
						value: option.id,
				  }))
				: [];

			return isArray
				? Property.StaticMultiSelectDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: componentOptions },
				  })
				: Property.StaticDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: componentOptions },
				  });
		}
		case 'option': {
			const options = field.allowedValues
				? field.allowedValues.map((option) => ({
						label: option.value,
						value: option.id,
				  }))
				: [];

			return isArray
				? Property.StaticMultiSelectDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: options },
				  })
				: Property.StaticDropdown({
						displayName: field.name,
						required: isRequired,
						options: { disabled: false, options: options },
				  });
		}
		case 'string': {
			return isArray
				? Property.Array({
						displayName: field.name,
						required: isRequired,
				  })
				: Property.LongText({
						displayName: field.name,
						required: isRequired,
				  });
		}
		case 'date':
			return Property.ShortText({
				displayName: field.name,
				description: 'Date as YYYY-MM-DD. A date-time is cut to its date as written; the time is ignored.',
				required: isRequired,
			});

		case 'datetime':
			return Property.DateTime({
				displayName: field.name,
				required: isRequired,
			});

		case 'number':
			return Property.Number({
				displayName: field.name,
				required: isRequired,
			});

		case 'project':
			return Property.ShortText({
				displayName: field.name,
				required: isRequired,
				description: 'The project key, not its name.',
				placeholder: 'PROJ',
			});

		case 'issuelink':
			return Property.ShortText({
				displayName: field.name,
				required: isRequired,
				description: 'The issue key, not its ID.',
				placeholder: 'PROJ-123',
			});
		default:
			return null;
	}
}

// Only certain fields support ADF in issues
// https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/#version
// - description and environment fields in issues.
// - textarea type custom fields (multi-line text fields) in issues. Single line custom fields (textfield) accept a string and don't handle Atlassian Document Format content.
export function isFieldAdfCompatible(field: IssueFieldMetaData) {
	const standardFields = ['description', 'environment'];

	return field.schema.custom?.includes('textarea') || standardFields.includes(field.key);
}

function parseArray(value: Array<string> | string): Array<string> {
	try {
		if (Array.isArray(value)) {
			return value;
		}

		const parsedValue = JSON.parse(value);
		if (Array.isArray(parsedValue)) {
			return parsedValue;
		}

		return [];
	} catch (e) {
		return [];
	}
}

// Function to format issue fields
// https://support.atlassian.com/cloud-automation/docs/advanced-field-editing-using-json/#Multi-user-picker-custom-field

export function formatIssueFields(
	fieldsMetadata: IssueFieldMetaData[],
	fieldsInput: Record<string, any>,
  adfFields: string[],
) {
	const fieldsOutput: Record<string, any> = {};

	for (const field of fieldsMetadata) {
		const key = field.key;
		const fieldInputValue = fieldsInput[key];

		// Skip if value is null, undefined, or empty string
		if (isNil(fieldInputValue) || fieldInputValue === '') continue;

		switch (field.schema.type) {
			case 'array': {
				const parsedArrayValue = parseArray(fieldInputValue);
				if (parsedArrayValue.length === 0) continue;

				fieldsOutput[key] =
					field.schema.items === 'string'
						? parsedArrayValue // Keep as flat array of strings
						: parsedArrayValue.map((item) =>
								field.schema.items === 'group' ? { groupId: item } : { id: item },
						  );
				break;
			}

			case 'user':
				fieldsOutput[key] = { accountId: fieldInputValue };
				break;
			case 'version':
			case 'option':
			case 'priority':
			case 'issuetype':
			case 'component':
				fieldsOutput[key] = { id: fieldInputValue };
				break;

			case 'issuelink':
				fieldsOutput[key] = { key: fieldInputValue };
				break;

			case 'group':
				fieldsOutput[key] = { groupId: fieldInputValue };
				break;

			case 'date':
				fieldsOutput[key] = toJiraDate({ value: fieldInputValue });
				break;

			case 'datetime':
				fieldsOutput[key] = dayjs(fieldInputValue).toISOString();
				break;

			case 'number':
				fieldsOutput[key] = Number(fieldInputValue);
				break;

			case 'project':
				fieldsOutput[key] = { key: fieldInputValue };
				break;

			case 'string': {
				if (isFieldAdfCompatible(field)) {
					if (adfFields.includes(key)) {
						fieldsOutput[key] = JSON.parse(fieldInputValue);
					} else {
						fieldsOutput[key] = {
							type: 'doc',
							version: 1,
							content: [
								{
									type: 'paragraph',
									content: [{ text: fieldInputValue, type: 'text' }],
								},
							],
						};
					}
				} else {
					fieldsOutput[key] = fieldInputValue;
				}
				break;
			}
			default:
				fieldsOutput[key] = fieldInputValue;
				break;
		}
	}

	return fieldsOutput;
}

export function transformCustomFields(
	fieldsMetadata: IssueFieldMetaData[],
	fieldsInput: Record<string, any>,
): Record<string, any> {
	const metadataNames = Object.fromEntries(fieldsMetadata.map((field) => [field.key, field.name]));
	const outputNames = uniqueFieldNames({
		fieldNames: Object.fromEntries(
			Object.keys(fieldsInput).map((key) => [key, key.startsWith('customfield_') ? metadataNames[key] ?? key : key]),
		),
	});
	return Object.fromEntries(Object.entries(fieldsInput).map(([key, value]) => [outputNames[key], value]));
}

export function withUniqueFieldNames({ fields }: { fields: IssueFieldMetaData[] }): IssueFieldMetaData[] {
	const names = uniqueFieldNames({ fieldNames: Object.fromEntries(fields.map((field) => [field.key, field.name])) });
	return fields.map((field) => ({ ...field, name: names[field.key] }));
}

function toJiraDate({ value }: { value: unknown }): string {
	const writtenDate = String(value).trim().match(/^\d{4}-\d{2}-\d{2}/);
	return writtenDate ? writtenDate[0] : dayjs(String(value)).format('YYYY-MM-DD');
}

async function searchIssueOptions({
	auth,
	scopeJql,
	searchValue,
}: {
	auth: JiraAuth;
	scopeJql?: string;
	searchValue?: string;
}): Promise<DropdownOption<string>[]> {
	const response = await sendJiraRequest({
		method: HttpMethod.POST,
		url: 'search/jql',
		auth,
		body: {
			fields: ['summary'],
			jql: issueSearchJql({ scopeJql, searchValue }),
			maxResults: ISSUE_OPTIONS_LIMIT,
		},
	});
	return (response.body as SearchIssuesResponse).issues.map((issue) => ({
		value: issue.id,
		label: `[${issue.key}] ${issue.fields.summary}`,
	}));
}

function issueSearchJql({ scopeJql, searchValue }: { scopeJql?: string; searchValue?: string }): string {
	const text = searchValue?.trim();
	const textCondition = text ? `(${issueTextCondition({ text })})` : undefined;
	const conditions = [scopeJql, textCondition].filter((condition) => !isNil(condition));
	const filter = conditions.length > 0 ? conditions.join(' AND ') : 'created <= now()';
	return `${filter} ORDER BY updated DESC`;
}

function issueTextCondition({ text }: { text: string }): string {
	const quoted = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
	const summaryCondition = `summary ~ "${quoted}*"`;
	return ISSUE_KEY_PATTERN.test(text) ? `key = "${quoted}" OR ${summaryCondition}` : summaryCondition;
}

const ISSUE_OPTIONS_LIMIT = 100;
const USERS_CUT_OFF_HINT = 'Showing the first 1,000 accounts. Not listed? Map the account ID.';
const ISSUE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

type UserFieldOptions = {
	options: DropdownOption<string>[];
	cutOff: boolean;
};
