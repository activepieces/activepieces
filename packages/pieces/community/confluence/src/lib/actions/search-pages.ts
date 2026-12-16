import { createAction, Property } from '@activepieces/pieces-framework';
import { propsValidation } from '@activepieces/pieces-common';
import * as z from 'zod/mini'
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { searchPagesOutputSchema } from '../output-schemas';

export const searchPagesAction = createAction({
	auth: confluenceAuth,
	name: 'search-pages',
	outputSchema: searchPagesOutputSchema,
	classification: 'SEARCH',
	displayName: 'Search Content (CQL)',
	description: 'Searches pages, blog posts and comments with a CQL query.',
	audience: 'human',
	aiMetadata: { description: 'Searches Confluence content using a CQL (Confluence Query Language) expression, paginating until the max-results cap is reached. Use for flexible, multi-criteria or keyword search across pages/blogposts/comments (by type, space, title, label, date, text); use Find Page by Title for exact-title lookups instead. Requires a valid CQL string. Read-only and idempotent.', idempotent: true },
	propertyGroups: [
		{ key: 'query', display: 'section', label: 'Query', icon: 'filter', props: ['cql', 'maxResults'] },
	],
	props: {
		cql: Property.LongText({
			displayName: 'CQL Query',
			description: 'Confluence Query Language. The default lists newest edits first.',
			placeholder: 'type = "page" AND space = "DOCS"',
			required: true,
			defaultValue: 'type = "page" ORDER BY lastmodified DESC',
		}),
		maxResults: Property.Number({
			displayName: 'Max Results',
			description: 'Up to 1,000.',
			required: true,
			defaultValue: 25,
		}),
		expand: Property.ShortText({
			displayName: 'Expand',
			description: 'Extra fields to include, comma-separated.',
			placeholder: 'body.storage,version',
			required: false,
			advanced: true,
		}),
	},
	async run(context) {
		const { cql, maxResults, expand } = context.propsValue;

		await propsValidation.validateZod(context.propsValue, {
			maxResults: z.number().check(z.minimum(1), z.maximum(1000)),
		});

		const all = await confluenceApi.searchContent({ auth: context.auth, cql, maxResults, expand });

		return { results: all, count: all.length };
	},
});
