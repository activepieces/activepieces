import { microsoftTeamsAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { microsoftTeamsProps } from '../common/props';
import { microsoftTeamsClient } from '../common/client';
import type { ChatMessage } from '../common/types';
import { microsoftTeamsListChannelMessagesOutputSchema } from '../output-schemas';

const PAGE_SIZE = 50;
const MAX_RESULTS = 500;
const DEFAULT_RESULTS = 20;

export const listChannelMessagesAction = createAction({
	auth: microsoftTeamsAuth,
	name: 'microsoft_teams_list_channel_messages_human',
	outputSchema: microsoftTeamsListChannelMessagesOutputSchema,
	classification: 'READ',
	displayName: 'List Channel Messages',
	description: 'Lists recent messages in a channel, with pagination handled for you.',
	audience: 'human',
	aiMetadata: {
		description:
			'Lists recent top-level messages from one Microsoft Teams channel, ordered by latest activity, so threads with new replies can appear before newer posts. Set Max Results for how many messages to fetch across pages, and turn on Include Replies to expand each thread with its replies. Use to read channel history on demand, for example the last 10 messages, without knowing message IDs. Idempotent read-only lookup.',
		idempotent: true,
	},
	props: {
		teamId: microsoftTeamsProps.teamId({ required: true }),
		channelId: microsoftTeamsProps.channelId({ required: true }),
		maxResults: Property.Number({
			displayName: 'Max Results',
			description: 'How many messages to return, from 1 to 500. Pages of 50 are fetched automatically.',
			required: false,
			defaultValue: DEFAULT_RESULTS,
			display: 'stepper',
			min: 1,
			max: MAX_RESULTS,
			step: 1,
		}),
		includeReplies: Property.Checkbox({
			displayName: 'Include Replies',
			description: 'Expand each message thread with its replies.',
			required: false,
			defaultValue: false,
		}),
	},
	async run(context) {
		const { teamId, channelId, maxResults, includeReplies } = context.propsValue;

		const n = Number(maxResults ?? DEFAULT_RESULTS);
		const limit = Number.isFinite(n)
			? Math.min(MAX_RESULTS, Math.max(1, Math.trunc(n)))
			: DEFAULT_RESULTS;

		const { items, error } = await microsoftTeamsClient.paginate<ChatMessage>({
			auth: context.auth,
			path: `/teams/${teamId}/channels/${channelId}/messages`,
			pageSize: Math.min(PAGE_SIZE, limit),
			maxItems: limit,
			expand: includeReplies ? 'replies' : undefined,
		});

		if (error && items.length === 0) {
			throw error;
		}

		return { value: items };
	},
});
