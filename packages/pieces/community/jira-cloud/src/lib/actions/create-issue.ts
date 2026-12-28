import { createAction, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { JiraAuth, jiraCloudAuth } from '../../auth';
import {
	getProjectIdDropdown,
	formatIssueFields,
	issueTypeIdProp,
	createPropertyDefinition,
	lazyUserFieldOptions,
	transformCustomFields,
	withUniqueFieldNames,
	isFieldAdfCompatible,
} from '../common/props';
import { jiraApiCall, jiraPaginatedApiCall } from '../common';
import { IssueFieldMetaData, VALID_CUSTOM_FIELD_TYPES } from '../common/types';
import { HttpMethod } from '@activepieces/pieces-common';
import { isNil } from '@activepieces/pieces-framework';

import { issueOutputSchema } from '../output-schemas';
async function getFields(auth: JiraAuth, projectId: string, issueTypeId: string): Promise<IssueFieldMetaData[]> {
	const fields = await jiraPaginatedApiCall<IssueFieldMetaData, 'fields'>({
		auth: auth,
		method: HttpMethod.GET,
		resourceUri: `/issue/createmeta/${projectId}/issuetypes/${issueTypeId}`,
		propertyName: 'fields',
	});

	if (!fields || !Array.isArray(fields)) {
		return [];
	}

	return fields;
}

export const createIssueAction = createAction({
	name: 'create_issue',
	classification: 'WRITE',
	displayName: 'Create Issue',
	description: 'Creates a new issue in a project.',
	audience: 'human',
	aiMetadata: {
		description:
			'Create a new Jira issue in a given project and issue type, with fields driven by that type\'s create screen (summary, description, custom fields, etc.); selected rich-text fields can be supplied as raw ADF JSON. Use for brand-new work items — to modify an existing one use Update Issue. Not idempotent: every run creates another issue.',
		idempotent: false,
	},
	auth: jiraCloudAuth,
	outputSchema: issueOutputSchema,
	propertyGroups: [
		{
			key: 'destination',
			display: 'section',
			label: 'Where',
			icon: 'inbox',
			props: ['projectId', 'issueTypeId'],
		},
		{
			key: 'fields',
			display: 'section',
			label: 'Issue Fields',
			icon: 'text',
			props: ['issueFields'],
		},
	],
	props: {
		projectId: getProjectIdDropdown(),
		issueTypeId: issueTypeIdProp('Issue Type'),
		issueFields: Property.DynamicProperties({
			auth: jiraCloudAuth,
			displayName: 'Fields',
			required: true,
			refreshers: ['projectId', 'issueTypeId'],
			props: async ({ auth, projectId, issueTypeId }) => {
				if (!auth || !issueTypeId || !projectId) {
					return {};
				}

				const props: DynamicPropsValue = {};

				const authValue = auth as JiraAuth;
				const projectIdValue =  projectId as unknown as string;
				const issueTypeIdValue =  issueTypeId as unknown as string;

				const fields = withUniqueFieldNames({ fields: await getFields(authValue, projectIdValue, issueTypeIdValue) });

				const userFieldOptions = lazyUserFieldOptions({ auth: authValue });
				for (const field of fields) {
					if (['project', 'issuetype'].includes(field.key)) {
						continue;
					}
					const customFieldType = field.schema.custom?.split(':')[1];
					const supported = isNil(customFieldType) || VALID_CUSTOM_FIELD_TYPES.includes(customFieldType);
					const prop = supported ? await createPropertyDefinition({ auth: authValue, field, isRequired: field.required, userFieldOptions }) : null;
					props[field.key] = prop ?? (field.required ? requiredJsonFieldProp({ displayName: field.name }) : null);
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
			refreshers: ['projectId', 'issueTypeId'],
			options: async ({ auth, projectId, issueTypeId }) => {
				if (!auth || !issueTypeId || !projectId) {
					return {
						disabled: true,
						options: [],
					};
				}

				const authValue = auth as JiraAuth;
				const projectIdValue =  projectId as unknown as string;
				const issueTypeIdValue =  issueTypeId as unknown as string;

				const fields = withUniqueFieldNames({ fields: await getFields(authValue, projectIdValue, issueTypeIdValue) });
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
		const { projectId, issueTypeId, adfFields } = context.propsValue;
		const inputIssueFields = context.propsValue.issueFields ?? {};

		if (isNil(projectId) || isNil(issueTypeId)) {
			throw new Error('Project ID and Issue Type ID are required');
		}

		const issueTypeFields = await jiraPaginatedApiCall<IssueFieldMetaData, 'fields'>({
			auth: context.auth,
			method: HttpMethod.GET,
			resourceUri: `/issue/createmeta/${projectId}/issuetypes/${issueTypeId}`,
			propertyName: 'fields',
		});

		const formattedAdfFields = adfFields || [];
    const formattedFields = formatIssueFields(issueTypeFields, inputIssueFields, formattedAdfFields);

		const response = await jiraApiCall<{ id: string; key: string }>({
			auth: context.auth,
			method: HttpMethod.POST,
			resourceUri: `/issue`,
			body: {
				fields: {
					issuetype: {
						id: issueTypeId,
					},
					project: {
						id: projectId,
					},
					...formattedFields,
				},
			},
		});

		const issue = await jiraApiCall<{
			expand: string;
			id: string;
			key: string;
			fields: Record<string, any>;
		}>({
			auth: context.auth,
			method: HttpMethod.GET,
			resourceUri: `/issue/${response.id}`,
		});

		const updatedIssueProperties = transformCustomFields(issueTypeFields, issue.fields);

		return {
			...issue,
			fields: updatedIssueProperties,
		};
	},
});

function requiredJsonFieldProp({ displayName }: { displayName: string }) {
	return Property.Json({
		displayName,
		description:
			'Required by Jira. Enter the value as Jira REST API JSON, e.g. {"value": "Parent", "child": {"value": "Child"}} for a cascading select.',
		required: true,
	});
}
