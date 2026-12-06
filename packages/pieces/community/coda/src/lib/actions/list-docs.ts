import { HttpMethod } from '@activepieces/pieces-common';
import { Property, createAction } from '@activepieces/pieces-framework';
import { codaAuth } from '../auth';
import { CodaPage, codaApi } from '../common/client';
import { codaProps } from '../common/ai-props';
import { listDocsActionOutputSchema } from '../output-schemas';

export const listDocsAction = createAction({
	auth: codaAuth,
	name: 'list_docs',
	classification: 'SEARCH',
	displayName: 'List Docs',
	description: 'Lists the docs you can open, one page at a time, with optional filters.',
	audience: 'both',
	aiMetadata: {
		description: 'Lists Coda docs the account can access, optionally filtered by a name search, owner, starred state, folder or workspace, one page at a time. Use to find a doc ID before working inside a doc; pass Next Page Token to continue. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		query: Property.ShortText({
			displayName: 'Search',
			description: 'Only docs whose name contains this text.',
			placeholder: 'Roadmap',
			required: false,
		}),
		isOwner: Property.Checkbox({
			displayName: 'Only Docs I Own',
			required: false,
			defaultValue: false,
			width: 'half',
		}),
		isStarred: Property.Checkbox({
			displayName: 'Only Starred Docs',
			required: false,
			defaultValue: false,
			width: 'half',
		}),
		folderId: Property.ShortText({
			displayName: 'Folder ID',
			description: 'Only docs in this folder.',
			placeholder: 'fl-AbC123',
			required: false,
			width: 'half',
		}),
		workspaceId: Property.ShortText({
			displayName: 'Workspace ID',
			description: 'Only docs in this workspace.',
			placeholder: 'ws-AbC123',
			required: false,
			width: 'half',
		}),
		limit: codaProps.limit({ max: 100, defaultValue: 25 }),
		pageToken: codaProps.pageToken(),
	},
	propertyGroups: [
		{ key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['query', 'isOwner', 'isStarred', 'folderId', 'workspaceId'] },
	],
	outputSchema: listDocsActionOutputSchema,
	async run(context) {
		const { query, isOwner, isStarred, folderId, workspaceId, limit, pageToken } = context.propsValue;
		const page = await codaApi.request<CodaPage<unknown>>({
			token: context.auth.secret_text,
			method: HttpMethod.GET,
			path: '/docs',
			operation: 'list docs',
			query: {
				query: query?.trim(),
				isOwner: isOwner === true ? true : undefined,
				isStarred: isStarred === true ? true : undefined,
				folderId: folderId?.trim(),
				workspaceId: workspaceId?.trim(),
				limit: codaApi.validateLimit({ limit, max: 100 }),
				pageToken: pageToken?.trim(),
			},
		});
		return codaApi.toPageOutput(page);
	},
});
