<<<<<<< HEAD
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
=======
import { Property, createAction } from '@activepieces/pieces-framework';
>>>>>>> origin/main
import { beehiivAuth } from '../common/auth';
import { publicationId } from '../common/props';
import { isNil } from '@activepieces/pieces-framework';
import { apiKeyOf, beehiivClient, pathFor } from '../common/client';
import { aiInput } from '../common/ai-props';
import { beehiivOutputSchemas } from '../common/output-schemas';

export const listPostsAction = createAction({
	auth: beehiivAuth,
	name: 'list_posts',
	classification: 'SEARCH',
	displayName: 'List Posts',
	description:
		'Retrieves posts of a publication, newest first by default. With Limit and Page empty it returns all matching posts (up to 10,000, or 1,000 when content is expanded); otherwise it returns only the requested page with paging info.',
	audience: 'both',
	aiMetadata: {
		description:
			'Lists posts of a beehiiv publication (Publication ID from "List Publications"), filtered by Audience (all, free, premium), Platform (all, web, email, both), Status (all, draft, confirmed = published or scheduled, archived), Content Tags (any tag matches) and Slugs, sorted by Order By and Direction (default created, newest first). Agents should always set Limit (1-100) and Page (1-100): the result is { items, page, limit, total_pages, total_results, has_more }; call again with Page + 1 while has_more is true. With Limit and Page both empty it returns every match in items (fails past 10,000, or past 1,000 when Expand Results includes any content; narrow the filters). Expand Results adds stats or rendered HTML; content can be very large, so in lists request only Stats and use "Get Post" for one post body. Read-only.',
		idempotent: true,
	},
	outputSchema: beehiivOutputSchemas.humanListPosts,
	props: {
		publicationId: publicationId,
		expand: Property.StaticMultiSelectDropdown({
			displayName: 'Extra Data',
			description: 'Extra details to return with each post.',
			required: false,
			options: {
				options: [
					{ label: 'Stats', value: 'stats' },
					{ label: 'Free Web Content', value: 'free_web_content' },
					{ label: 'Free Email Content', value: 'free_email_content' },
					{ label: 'Free RSS Content', value: 'free_rss_content' },
					{ label: 'Premium Web Content', value: 'premium_web_content' },
					{ label: 'Premium Email Content', value: 'premium_email_content' },
				],
			},
		}),
		audience: Property.StaticDropdown({
			displayName: 'Audience',
			required: true,
			defaultValue: 'all',
			options: {
				options: [
					{ label: 'All', value: 'all' },
					{ label: 'Free', value: 'free' },
					{ label: 'Premium', value: 'premium' },
				],
			},
			width: 'half',
		}),
		platform: Property.StaticDropdown({
			displayName: 'Platform',
			required: true,
			defaultValue: 'all',
			options: {
				options: [
					{ label: 'All', value: 'all' },
					{ label: 'Web', value: 'web' },
					{ label: 'Email', value: 'email' },
					{ label: 'Both', value: 'both' },
				],
			},
			width: 'half',
		}),
		status: Property.StaticDropdown({
			displayName: 'Status',
			required: true,
			defaultValue: 'all',
			options: {
				options: [
					{ label: 'All', value: 'all' },
					{ label: 'Draft', value: 'draft' },
					{ label: 'Confirmed', value: 'confirmed' },
					{ label: 'Archived', value: 'archived' },
				],
			},
		}),
		content_tags: Property.Array({
			displayName: 'Content Tags',
			description: 'Only return posts with any of these tags.',
			required: false,
		}),
<<<<<<< HEAD
		paging_info: Property.MarkDown({
			value: 'Leave Limit and Page empty to get every post.',
			variant: MarkdownVariant.INFO,
=======
		slugs: Property.Array({
			displayName: 'Slugs',
			description: 'Only posts with these URL slugs.',
			required: false,
		}),
		order_by: Property.StaticDropdown<string>({
			displayName: 'Order By',
			description: 'Sort field (default Created).',
			required: false,
			options: {
				options: [
					{ label: 'Created', value: 'created' },
					{ label: 'Publish Date', value: 'publish_date' },
					{ label: 'Displayed Date', value: 'displayed_date' },
				],
			},
		}),
		direction: Property.StaticDropdown<string>({
			displayName: 'Direction',
			description: 'Newest first (default) or oldest first.',
			required: false,
			options: {
				options: [
					{ label: 'Newest first', value: 'desc' },
					{ label: 'Oldest first', value: 'asc' },
				],
			},
>>>>>>> origin/main
		}),
		limit: Property.Number({
			displayName: 'Limit',
			description: 'Posts per page, 1 to 100.',
			required: false,
			width: 'half',
		}),
		page: Property.Number({
			displayName: 'Page',
			description: 'Page number, starting at 1.',
			required: false,
			width: 'half',
		}),
	},
	propertyGroups: [
		{
			key: 'posts',
			display: 'section',
			label: 'Posts',
			icon: 'filter',
			props: ['publicationId', 'audience', 'platform', 'status', 'content_tags'],
		},
		{
			key: 'results',
			display: 'section',
			label: 'Results',
			icon: 'sliders',
			props: ['expand', 'paging_info', 'limit', 'page'],
		},
	],
	async run(context) {
		const { publicationId, page, limit, status, platform, audience } = context.propsValue;
		const apiKey = apiKeyOf(context.auth);
		const path = `${pathFor(['publications', publicationId])}/posts`;
		const expand = aiInput.textList({ value: context.propsValue.expand, label: 'Expand Results' });
		const query = {
			audience,
			platform,
			status,
			order_by: aiInput.oneOf({ value: context.propsValue.order_by, label: 'Order By', allowed: ORDER_BY_VALUES }) ?? 'created',
			direction: aiInput.oneOf({ value: context.propsValue.direction, label: 'Direction', allowed: DIRECTION_VALUES }) ?? 'desc',
			'expand[]': expand,
			'content_tags[]': aiInput.textList({ value: context.propsValue.content_tags, label: 'Content Tags' }),
			'slugs[]': aiInput.textList({ value: context.propsValue.slugs, label: 'Slugs' }),
		};
<<<<<<< HEAD
		if (expand.length > 0) {
			queryParams['expand'] = (expand as string[]).join(',');
		}

		if (tags.length > 0) {
			queryParams['content_tags'] = tags as string[];
		}

		if (isNil(page) && isNil(limit)) {
			const response = await BeehiivPaginatedApiCall({
				apiKey: context.auth.secret_text,
				method: HttpMethod.GET,
				resourceUri: `/publications/${publicationId}/posts`,
				query: queryParams,
=======

		if (isNil(page) && isNil(limit)) {
			const items = await beehiivClient.listAllPaged<Record<string, unknown>>({
				apiKey,
				path,
				operation: 'list posts',
				query,
				maxItems: expand?.some((field) => field !== 'stats') ? MAX_ITEMS_WITH_CONTENT : MAX_ITEMS,
				retryPending: true,
>>>>>>> origin/main
			});
			return { items, total_results: items.length, has_more: false };
		}

<<<<<<< HEAD
		const response = await beehiivApiCall<{ data: Record<string, any>[] }>({
			apiKey: context.auth.secret_text,
			method: HttpMethod.GET,
			resourceUri: `/publications/${publicationId}/posts`,
			query: {
				page,
				limit,
				...queryParams,
			},
=======
		return beehiivClient.listPage<Record<string, unknown>>({
			apiKey,
			path,
			operation: 'list posts',
			query,
			page: aiInput.integerInRange({ value: page, label: 'Page', min: 1, max: 100, fallback: 1 }),
			limit: aiInput.integerInRange({ value: limit, label: 'Limit', min: 1, max: 100, fallback: DEFAULT_LIMIT }),
			retryPending: true,
>>>>>>> origin/main
		});
	},
});

const MAX_ITEMS = 10_000;

const MAX_ITEMS_WITH_CONTENT = 1_000;

const DEFAULT_LIMIT = 10;

const ORDER_BY_VALUES = ['created', 'publish_date', 'displayed_date'] as const;

const DIRECTION_VALUES = ['asc', 'desc'] as const;
