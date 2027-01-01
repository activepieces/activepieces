import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { ProsperItem, prosperRequest, withoutEmpty } from '../common/client';

export const createArticleDraftAction = createAction({
	auth: prosperSocialAuth,
	name: 'create_article_draft',
	classification: 'WRITE',
	displayName: 'Create Article Draft',
	description: 'Creates a draft article that you can review and publish in Prosper Social.',
	audience: 'both',
	aiMetadata: {
		description:
			'Creates an unpublished article draft in Prosper Social from a title and plain text; the creator reviews and publishes it later. Each call creates a new draft, so retries duplicate.',
		idempotent: false,
	},
	props: {
		title: Property.ShortText({
			displayName: 'Title',
			description: 'Title of the article.',
			required: true,
		}),
		text: Property.LongText({
			displayName: 'Text',
			description: 'Body of the article. Leave an empty line between paragraphs.',
			required: false,
		}),
		subtitle: Property.ShortText({
			displayName: 'Subtitle',
			description: 'Optional subtitle shown under the title.',
			required: false,
		}),
	},
	async run(context) {
		const response = await prosperRequest<ProsperItem<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.POST,
			path: '/brouillons',
			body: withoutEmpty({
				titre: context.propsValue.title,
				texte: context.propsValue.text,
				sous_titre: context.propsValue.subtitle,
			}),
		});
		return response.data;
	},
});
