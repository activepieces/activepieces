import { HttpMethod } from '@activepieces/pieces-common';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { codaAuth } from '../auth';
import { codaApi } from '../common/client';
import { codaProps } from '../common/ai-props';
import { createDocActionOutputSchema } from '../output-schemas';

export const createDocAction = createAction({
	auth: codaAuth,
	name: 'create_doc',
	classification: 'WRITE',
	displayName: 'Create Doc',
	description: 'Creates a blank doc, or a copy of an existing doc.',
	audience: 'both',
	aiMetadata: {
		description: 'Creates a new Coda doc, blank with an optional first page of Markdown/HTML, or as a full copy of a source doc (tables, formulas and buttons included). Use a copy when a template doc already has the tables you need, since tables cannot be created through the API. Requires the Doc Maker role. Not idempotent: each call creates another doc.',
		idempotent: false,
	},
	props: {
		title: Property.ShortText({
			displayName: 'Title',
			placeholder: 'Q3 Planning',
			required: true,
		}),
		folderId: Property.ShortText({
			displayName: 'Folder ID',
			description: 'Defaults to My docs.',
			placeholder: 'fl-AbC123',
			required: false,
			width: 'half',
		}),
		timezone: Property.ShortText({
			displayName: 'Time Zone',
			placeholder: 'America/New_York',
			required: false,
			width: 'half',
		}),
		sourceDoc: Property.ShortText({
			displayName: 'Copy From Doc',
			description: 'ID or link of the doc to copy. Leave empty for a blank doc.',
			placeholder: 'AbC123xyZ or https://coda.io/d/…',
			required: false,
		}),
		firstPageInfo: Property.MarkDown({
			value: 'Only for a blank doc. Leave these empty when copying a doc.',
			variant: MarkdownVariant.INFO,
		}),
		pageName: Property.ShortText({
			displayName: 'First Page Name',
			placeholder: 'Overview',
			required: false,
		}),
		contentFormat: codaProps.contentFormat(),
		pageContent: Property.LongText({
			displayName: 'First Page Content',
			required: false,
		}),
		waitForCompletion: codaProps.waitForCompletion(),
	},
	propertyGroups: [
		{ key: 'doc', display: 'section', label: 'New doc', icon: 'file', props: ['title', 'folderId', 'timezone', 'sourceDoc'] },
		{ key: 'firstPage', display: 'section', label: 'First page', icon: 'text', props: ['firstPageInfo', 'pageName', 'contentFormat', 'pageContent'] },
	],
	outputSchema: createDocActionOutputSchema,
	async run(context) {
		const { title, sourceDoc, folderId, timezone, pageName, pageContent, contentFormat, waitForCompletion } = context.propsValue;
		if (!title || title.trim().length === 0) {
			throw new Error('Title is required.');
		}
		const copyFrom = sourceDoc && sourceDoc.trim().length > 0 ? codaApi.parseDocId(sourceDoc) : undefined;
		if (copyFrom && (pageName?.trim() || pageContent?.trim())) {
			throw new Error('First Page Name and First Page Content only apply to a blank doc. Leave them empty when copying a doc.');
		}
		const initialPage =
			!copyFrom && (pageName?.trim() || pageContent?.trim())
				? {
						name: pageName?.trim() || title.trim(),
						...(pageContent?.trim()
							? { pageContent: { type: 'canvas', canvasContent: { format: contentFormat ?? 'markdown', content: pageContent } } }
							: {}),
					}
				: undefined;
		const token = context.auth.secret_text;
		const doc = await codaApi.request<CreatedDoc>({
			token,
			method: HttpMethod.POST,
			path: '/docs',
			operation: 'create doc',
			body: {
				title: title.trim(),
				...(copyFrom ? { sourceDoc: copyFrom } : {}),
				...(folderId?.trim() ? { folderId: folderId.trim() } : {}),
				...(timezone?.trim() ? { timezone: timezone.trim() } : {}),
				...(initialPage ? { initialPage } : {}),
			},
		});
		const mutation = doc.requestId
			? await codaApi.settleMutation({ token, requestId: doc.requestId, waitForCompletion })
			: { requestId: null, completed: true, warning: null };
		return { ...doc, ...mutation };
	},
});

type CreatedDoc = {
	id: string;
	requestId?: string;
	[key: string]: unknown;
};
