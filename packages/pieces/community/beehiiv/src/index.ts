import { createPiece } from '@activepieces/pieces-framework';
import { createSubscriptionAction } from './lib/actions/create-subscription.action';
import { updateSubscriptionAction } from './lib/actions/update-subscription.action';
import { deleteSubscriptionAction } from './lib/actions/delete-subscription.action';
import { listSubscriptionsAction } from './lib/actions/list-subscriptions.action';
import { addSubscriptionToAutomationAction } from './lib/actions/add-subscription-to-automation.action';
import { listAutomationsAction } from './lib/actions/list-automations.action';
import { listPostsAction } from './lib/actions/list-posts.action';
import { newPostSentTrigger } from './lib/triggers/new-post-sent.trigger';
import { userUnsubscribesTrigger } from './lib/triggers/user-unsubscribes.trigger';
import { newSubscriptionConfirmedTrigger } from './lib/triggers/new-subscription-confirmed.trigger';
import { newSubscriberCreatedTrigger } from './lib/triggers/new-subscriber-created.trigger';
import { PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { beehiivAuth } from './lib/common/auth';
import { apiKeyOf, BEEHIIV_API_URL } from './lib/common/client';
import { beehiivAiActions } from './lib/actions/ai';

export const beehiiv = createPiece({
	displayName: 'Beehiiv',
	auth: beehiivAuth,
	minimumSupportedRelease: '0.88.2',
	logoUrl: 'https://cdn.activepieces.com/pieces/beehiiv.png',
	authors: ['onyedikachi-david', 'kishanprmr', 'tosh2308', 'OdaiAhmed99'],
	categories: [PieceCategory.MARKETING],
	actions: [
		createSubscriptionAction,
		updateSubscriptionAction,
		deleteSubscriptionAction,
		listSubscriptionsAction,
		addSubscriptionToAutomationAction,
		listAutomationsAction,
		listPostsAction,
		...beehiivAiActions,
		createCustomApiCallAction({
			auth: beehiivAuth,
			baseUrl: () => BEEHIIV_API_URL,
			props: {
				url: {
					description: `Full URL, or a path relative to ${BEEHIIV_API_URL}`,
					placeholder: '/publications',
				},
			},
			authMapping: async (auth) => {
				return {
					Authorization: `Bearer ${apiKeyOf(auth)}`,
				};
			},
		}),
	],
	triggers: [newPostSentTrigger, userUnsubscribesTrigger, newSubscriptionConfirmedTrigger, newSubscriberCreatedTrigger],
});
