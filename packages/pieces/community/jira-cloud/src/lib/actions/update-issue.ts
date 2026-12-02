import { DynamicPropsValue, MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { JiraAuth, jiraCloudAuth } from '../../auth';
import {
	createPropertyDefinition,
	lazyUserFieldOptions,
	formatIssueFields,
	issueIdOrKeyProp,
	issueStatusIdProp,
	transformCustomFields,
	withUniqueFieldNames,
	isFieldAdfCompatible,
} from '../common/props';
import { jiraApiCall } from '../common';
import { IssueFieldMetaData, VALID_CUSTOM_FIELD_TYPES } from '../common/types';
import { HttpMethod } from '@activepieces/pieces-common';
import { isNil, tryCatch } from '@activepieces/pieces-framework';

import { issueOutputSchema } from '../output-schemas';
async function getFields(auth: JiraAuth, issueId: string): Promise<IssueFieldMetaData[]> {
	const response = await jiraApiCall<{ fields: { [x: string]: IssueFieldMetaData } }>({
		auth: auth,
		method: HttpMethod.GET,
		resourceUri: `/issue/${issueId}/editmeta`,
	});

	const fields: IssueFieldMetaData[] = [];
	for (const key in response.fields) {
		fields.push(response.fields[key]);
	}

	if (!fields || !Array.isArray(fields)) {
		return [];
	}

	return fields;
}

export const updateIssueAction = createAction({
	name: 'update_issue',
	classification: 'WRITE',
	displayName: 'Update Issue',
	description: "Changes an issue's fields and, optionally, moves it to a new status.",
	audience: 'human',
	aiMetadata: {
		description:
			'Update fields on an existing Jira issue (by ID or key) using its edit screen — summary, description, custom fields, etc. — with optional ADF JSON for rich-text fields, and optionally trigger a status transition in the same run; returns the refreshed issue. Use to modify existing items rather than Create Issue. Field updates are idempotent (same values yield the same state), though a repeated status transition may fail once already applied.',
		idempotent: true,
	},
	auth: jiraCloudAuth,
	outputSchema: issueOutputSchema,
	propertyGroups: [
		{
			key: 'issue',
			display: 'section',
			label: 'Issue',
			icon: 'inbox',
			props: ['issueId', 'statusId'],
		},
		{
			key: 'changes',
			display: 'section',
			label: 'Changes',
			icon: 'sliders',
			props: ['changesInfo', 'issueFields'],
		},
	],
	props: {
		issueId: issueIdOrKeyProp('Issue', true),
		statusId: {
			...issueStatusIdProp('Transition', false),
			description: 'Moves the issue to the chosen status. Empty: no change.',
		},
		changesInfo: Property.MarkDown({
			value: 'Empty fields keep their current value.',
			variant: MarkdownVariant.INFO,
		}),
		issueFields: Property.DynamicProperties({
			auth: jiraCloudAuth,
			displayName: 'Fields',
			required: true,
			refreshers: ['issueId'],
			props: async ({ auth, issueId }) => {
				if (!auth || !issueId) {
					return {};
				}

				const props: DynamicPropsValue = {};

				const authValue = auth as JiraAuth;
				const issueIdValue = issueId as unknown as string;

				const fields = withUniqueFieldNames({ fields: await getFields(authValue, issueIdValue) });
				const userFieldOptions = lazyUserFieldOptions({ auth: authValue });

				for (const field of fields) {
					// skip invalid custom fields
					if (field.schema.custom) {
						const customFieldType = field.schema.custom.split(':')[1];
						if (!VALID_CUSTOM_FIELD_TYPES.includes(customFieldType)) {
							continue;
						}
					}

					if (field.key === 'issuetype') {
						props[field.key] = Property.StaticDropdown({
							displayName: field.name,
							required: false,
							options: {
								disabled: false,
								options: field.allowedValues
									? field.allowedValues.map((option) => ({
											label: option.name,
											value: option.id,
									  }))
									: [],
							},
						});
					} else {
						props[field.key] = await createPropertyDefinition({ auth: authValue, field, userFieldOptions });
					}
				}
				// Remove null props
				return Object.fromEntries(Object.entries(props).filter(([_, prop]) => prop !== null));
			},
		}),
		adfFields: Property.MultiSelectDropdown({
			auth: jiraCloudAuth,
			displayName: 'Fields Given as ADF JSON',
			description: 'Fields whose value is Atlassian Document Format JSON, not plain text.',
			required: false,
			advanced: true,
			refreshers: ['issueId'],
			options: async ({ auth, issueId }) => {
				if (!auth || !issueId) {
					return {
						disabled: true,
						options: [],
					};
				}

				const authValue = auth as JiraAuth;
				const issueIdValue = issueId as unknown as string;

				const fields = withUniqueFieldNames({ fields: await getFields(authValue, issueIdValue) });
				const adfCompatibleFields = fields.filter(isFieldAdfCompatible);
				const fieldOptions = adfCompatibleFields.map(field => ({
					label: field.name,
					value: field.key,
				}))
	
				return {
					disabled: false,
					options: fieldOptions,
				};
			},
		}),
	},
	async run(context) {
		const { issueId, statusId } = context.propsValue;
		const inputIssueFields = context.propsValue.issueFields ?? {};
		const adfFields = context.propsValue.adfFields ?? [];

		if (isNil(issueId)) {
			throw new Error('Issue ID is required');
		}

		const hasTransition = !isNil(statusId) && statusId !== '';
		if (hasTransition) {
			await assertTransitionAvailable({ auth: context.auth, issueId, statusId });
		}
		const fieldsNow = await getFields(context.auth, issueId);
		const fieldValuesNow = formatIssueFields(fieldsNow, inputIssueFields, adfFields);
		const editableNowKeys = new Set(fieldsNow.map((field) => field.key));
		const editableNow = Object.keys(inputIssueFields)
			.filter((key) => hasValue({ value: inputIssueFields[key] }))
			.every((key) => editableNowKeys.has(key));

		if (!hasTransition || editableNow) {
			await writeFields({ auth: context.auth, issueId, fields: fieldValuesNow });
			if (hasTransition) {
				await transitionIssue({ auth: context.auth, issueId, statusId });
			}
			return readIssue({ auth: context.auth, issueId, fieldsMetadata: fieldsNow });
		}

		await transitionIssue({ auth: context.auth, issueId, statusId });
		const { data: fieldsAfter, error } = await tryCatch(async () => {
			const fieldsAfterTransition = await getFields(context.auth, issueId);
			await writeFields({
				auth: context.auth,
				issueId,
				fields: formatIssueFields(fieldsAfterTransition, inputIssueFields, adfFields),
			});
			return fieldsAfterTransition;
		});
		if (error) {
			throw new Error(`Issue ${issueId} was moved to its new status, but the field update failed: ${error.message}`);
		}
		return readIssue({ auth: context.auth, issueId, fieldsMetadata: fieldsAfter });
	},
});

function hasValue({ value }: { value: unknown }): boolean {
	if (Array.isArray(value)) {
		return value.length > 0;
	}
	return !isNil(value) && value !== '';
}

async function assertTransitionAvailable({ auth, issueId, statusId }: { auth: JiraAuth; issueId: string; statusId: string }) {
	const { transitions } = await jiraApiCall<{ transitions: Array<{ id: string }> }>({
		auth,
		method: HttpMethod.GET,
		resourceUri: `/issue/${issueId}/transitions`,
	});
	if (!transitions.some((transition) => transition.id === statusId)) {
		throw new Error(`Transition ${statusId} is not available for issue ${issueId} in its current status. Nothing was changed.`);
	}
}

async function transitionIssue({ auth, issueId, statusId }: { auth: JiraAuth; issueId: string; statusId: string }) {
	await jiraApiCall({
		auth,
		method: HttpMethod.POST,
		resourceUri: `/issue/${issueId}/transitions`,
		body: { transition: { id: statusId } },
	});
}

async function writeFields({ auth, issueId, fields }: { auth: JiraAuth; issueId: string; fields: Record<string, unknown> }) {
	if (Object.keys(fields).length === 0) {
		return;
	}
	await jiraApiCall({
		auth,
		method: HttpMethod.PUT,
		resourceUri: `/issue/${issueId}`,
		body: { fields },
	});
}

async function readIssue({ auth, issueId, fieldsMetadata }: { auth: JiraAuth; issueId: string; fieldsMetadata: IssueFieldMetaData[] }) {
	const issue = await jiraApiCall<{
		expand: string;
		id: string;
		key: string;
		fields: Record<string, any>;
	}>({
		auth,
		method: HttpMethod.GET,
		resourceUri: `/issue/${issueId}`,
	});

	return {
		...issue,
		fields: transformCustomFields(fieldsMetadata, issue.fields),
	};
}
