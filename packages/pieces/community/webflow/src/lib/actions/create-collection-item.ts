import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { webflowAuth } from '../auth';
import { webflowApi } from '../common/api';
import { webflowClient } from '../common/client';
import { webflowProps } from '../common/props';
import { webflowUtils } from '../common/utils';
import { createCollectionItemOutputSchema } from '../output-schemas';

export const createCollectionItemAction = createAction({
	auth: webflowAuth,
	name: 'create_collection_item',
	outputSchema: createCollectionItemOutputSchema,
	classification: 'WRITE',
	displayName: 'Create Collection Item',
	description: 'Adds a new item to a CMS collection.',
	audience: 'human',
	aiMetadata: { description: 'Creates a new item in a Webflow CMS collection. Provide the collection ID and the field values (keyed by field slug); optionally mark the item as archived or draft. Use to add CMS content like blog posts or products. Each call creates a distinct item, so it is not idempotent.', idempotent: false },
	propertyGroups: [
		{ key: 'destination', display: 'section', label: 'Add To', icon: 'inbox', props: ['site_id', 'collection_id'] },
		{ key: 'item', display: 'section', label: 'Item', icon: 'text', props: ['collection_fields'] },
		{ key: 'status', display: 'section', label: 'Status', icon: 'sliders', props: ['is_draft', 'is_archived', 'publish_note'] },
	],
	props: {
		site_id: webflowProps.siteId({ required: true }),
		collection_id: webflowProps.collectionId({ required: true }),
		collection_fields: webflowProps.collectionFields({ required: true }),
		is_draft: Property.Checkbox({
			displayName: 'Draft',
			description: 'Drafts stay off the live site, even after a site publish.',
			required: false,
			defaultValue: false,
			width: 'half',
		}),
		is_archived: Property.Checkbox({
			displayName: 'Archived',
			description: 'Archived items are hidden from the site and collection lists.',
			required: false,
			defaultValue: false,
			width: 'half',
		}),
		publish_note: Property.MarkDown({
			value: 'New items reach the live site when it is next published, or with **Publish Collection Item**.',
			variant: MarkdownVariant.INFO,
		}),
	},
	async run(context) {
		const collectionId = context.propsValue.collection_id;
		const isArchived = context.propsValue.is_archived;
		const isDraft = context.propsValue.is_draft;
		const collectionInputFields = context.propsValue.collection_fields;

		const { fields } = await webflowApi.getCollection({
			auth: context.auth,
			collectionId,
		});

		return await webflowClient.request<unknown>({
			auth: context.auth,
			method: HttpMethod.POST,
			path: `/v2/collections/${encodeURIComponent(collectionId)}/items`,
			body: {
				isArchived: isArchived ?? false,
				isDraft: isDraft ?? false,
				fieldData: webflowUtils.formatFieldData({ fields, values: collectionInputFields }),
			},
		});
	},
});
