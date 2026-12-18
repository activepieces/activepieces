import { Client } from '@hubspot/api-client';
import { getHubspotAccessToken, hubspotAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { pageType } from '../common/props';
import { pageOutputSchema } from '../output-schemas';

export const getPageAction = createAction({
	auth: hubspotAuth,
	name: 'get-page',
	classification: 'READ',
	displayName: 'Get Page',
	description: 'Gets a landing page or site page by its ID.',
	audience: 'both',
	aiMetadata: {
		description:
			'Fetch the details of a single HubSpot CMS page by its ID. Use when you already have a page ID and need its current data; the page type input selects whether to read a site page or a landing page. Read-only and repeatable.',
		idempotent: true,
	},
	outputSchema: pageOutputSchema,
	propertyGroups: [
		{
			key: 'page',
			display: 'section',
			label: 'Page',
			icon: 'file',
			props: ['pageType', 'pageId'],
		},
	],
	props: {
		pageType: pageType,
		pageId: Property.ShortText({
			displayName: 'Page ID',
			description: 'Map it from an earlier step like Create Page.',
			required: true,
		}),
	},
	async run(context) {
		const { pageId, pageType } = context.propsValue;
		const pagePath = pageType === 'site_page' ? 'site-pages' : 'landing-pages';
		const client = new Client({ accessToken: getHubspotAccessToken(context.auth) });
		const response = await client.apiRequest({
			method: 'GET',
			path: `/cms/v3/pages/${pagePath}/${encodeURIComponent(pageId)}`,
		});
		const body: unknown = await response.json().catch(() => undefined);
		if (!response.ok) {
			throw new Error(`HubSpot could not return page ${pageId} (status ${response.status}): ${vendorMessage({ body })}`);
		}
		if (body === undefined) {
			throw new Error(`HubSpot returned no page data for page ${pageId} (status ${response.status}).`);
		}
		return body;
	},
});

function vendorMessage({ body }: { body: unknown }): string {
	if (typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string') {
		return body.message;
	}
	return 'no error message';
}
