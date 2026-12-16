import { intercomAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { commonProps, intercomClient } from '../common';
import { collectionIdProp } from '../common/props';
import { articleOutputSchema } from '../output-schemas';

export const createArticleAction = createAction({
	auth: intercomAuth,
	name: 'create-article',
	classification: 'WRITE',
	displayName: 'Create Article',
	description: 'Creates a new article in your Help Center.',
	audience: 'human',
	aiMetadata: { description: 'Create a new Help Center article with title, optional description and body, an author admin, and a draft or published state, optionally nested under a parent collection. Always creates a new article, so it is not idempotent and repeated calls produce duplicates.', idempotent: false },
	propertyGroups: [
		{ key: 'article', display: 'section', label: 'Article', icon: 'file', props: ['info', 'title', 'description', 'body'] },
		{ key: 'publishing', display: 'section', label: 'Publishing', icon: 'send', props: ['authorId', 'state', 'collectionId'] },
	],
	props: {
		info: Property.MarkDown({
			value: 'The body accepts HTML.',
			variant: MarkdownVariant.INFO,
		}),
		title: Property.LongText({
			displayName: 'Title',
			required: true,
		}),
		description: Property.ShortText({
			displayName: 'Description',
			description: 'Short summary shown under the title.',
			required: false,
		}),
		body: Property.LongText({
			displayName: 'Body',
			required: false,
		}),
		authorId: commonProps.admins({ displayName: 'Author', required: true }),
		state: Property.StaticDropdown({
			displayName: 'State',
			required: true,
			display: 'cards',
			defaultValue: 'draft',
			options: {
				disabled: false,
				options: [
					{ label: 'Draft', value: 'draft', icon: 'file' },
					{ label: 'Published', value: 'published', icon: 'send' },
				],
			},
		}),
		collectionId: collectionIdProp({ displayName: 'Parent Collection', required: false, description: 'Leave empty to keep the article outside any collection.' }),
	},
	outputSchema: articleOutputSchema,
	async run(context) {
		const { authorId, collectionId, title, description, body, state } = context.propsValue;

		if (!authorId) {
			throw new Error('Author is required');
		}

		const client = await intercomClient(context.auth);

		const response = await client.articles.create({
			title,
			description,
			body,
			author_id: Number(authorId),
			state: state as 'published' | 'draft',
			parent_id: collectionId ? Number(collectionId) : undefined,
		});

		return response;
	},
});
