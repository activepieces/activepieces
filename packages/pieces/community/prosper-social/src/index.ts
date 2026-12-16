import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { PROSPER_SOCIAL_API, prosperSocialAuth } from './lib/auth';
import { createArticleDraftAction } from './lib/actions/create-article-draft.action';
import { createEpisodeDraftAction } from './lib/actions/create-episode-draft.action';
import { addSubscriberAction } from './lib/actions/add-subscriber.action';
import { listSubscribersAction } from './lib/actions/list-subscribers.action';
import { listArticlesAction } from './lib/actions/list-articles.action';
import { listPostsAction } from './lib/actions/list-posts.action';
import { getStatisticsAction } from './lib/actions/get-statistics.action';
import { listPaidSubscriptionsAction } from './lib/actions/list-paid-subscriptions.action';
import { newSubscriberTrigger } from './lib/triggers/new-subscriber.trigger';
import { subscriberRemovedTrigger } from './lib/triggers/subscriber-removed.trigger';
import { newPaidSubscriptionTrigger } from './lib/triggers/new-paid-subscription.trigger';
import { paidSubscriptionEndedTrigger } from './lib/triggers/paid-subscription-ended.trigger';
import { articlePublishedTrigger } from './lib/triggers/article-published.trigger';
import { postPublishedTrigger } from './lib/triggers/post-published.trigger';
import { newCommentTrigger } from './lib/triggers/new-comment.trigger';
import { tipReceivedTrigger } from './lib/triggers/tip-received.trigger';

export const prosperSocial = createPiece({
	displayName: 'Prosper Social',
	description: 'The platform for creators: newsletters, articles, podcasts, paid subscriptions and tips.',
	auth: prosperSocialAuth,
	minimumSupportedRelease: '0.88.2',
	logoUrl: 'https://cdn.activepieces.com/pieces/prosper-social.png',
	authors: ['prosper-9'],
	categories: [PieceCategory.MARKETING],
	actions: [
		createArticleDraftAction,
		createEpisodeDraftAction,
		addSubscriberAction,
		listSubscribersAction,
		listArticlesAction,
		listPostsAction,
		getStatisticsAction,
		listPaidSubscriptionsAction,
		createCustomApiCallAction({
			baseUrl: () => PROSPER_SOCIAL_API,
			auth: prosperSocialAuth,
			authMapping: async (auth) => ({
				Authorization: `Bearer ${auth.secret_text}`,
			}),
		}),
	],
	triggers: [
		newSubscriberTrigger,
		subscriberRemovedTrigger,
		newPaidSubscriptionTrigger,
		paidSubscriptionEndedTrigger,
		articlePublishedTrigger,
		postPublishedTrigger,
		newCommentTrigger,
		tipReceivedTrigger,
	],
});
