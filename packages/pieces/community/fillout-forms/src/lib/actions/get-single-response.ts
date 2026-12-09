import { createAction, isNil, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common';
import { formIdDropdown, submissionIdDropdown } from '../common/props';
import { filloutFormsAuth } from '../auth';
import { getSingleResponseActionOutputSchema } from '../output-schemas';

export const getSingleResponse = createAction({
	auth: filloutFormsAuth,
	name: 'getSingleResponse',
	classification: 'READ',
	displayName: 'Get Single Response',
	description: 'Gets one response to a form.',
	audience: 'both',
	aiMetadata: { description: 'Retrieves one specific submission from a Fillout form, keyed by form ID and submission ID. Use when you already know the submission ID and need its full details, rather than listing all responses. Read-only and idempotent.', idempotent: true },
	outputSchema: getSingleResponseActionOutputSchema,
	propertyGroups: [
		{ key: 'response', display: 'section', label: 'Which response', icon: 'file', props: ['formId', 'submissionId'] },
	],
	props: {
		formId: formIdDropdown,
		submissionId: submissionIdDropdown,
		includeEditLink: Property.Checkbox({
			displayName: 'Include Edit Link',
			required: false,
			advanced: true,
			description: 'Adds a link where the answers can be edited.',
		}),
	},
	async run(context) {
		const apiKey = context.auth.secret_text;

		const { formId, submissionId } = context.propsValue;

		const { includeEditLink } = context.propsValue;
		const queryParams: Record<string, string> = isNil(includeEditLink)
			? {}
			: { includeEditLink: String(includeEditLink) };

		const response = await makeRequest({
			apiKey,
			method: HttpMethod.GET,
			path: `/forms/${formId}/submissions/${submissionId}`,
			queryParams,
		});
		return response;
	},
});
