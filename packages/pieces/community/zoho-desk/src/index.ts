import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { zohoDeskAuth } from './lib/auth';
import { zohoDeskClient } from './lib/common/client';
import { zohoDeskProps } from './lib/common/props';
import { listTicketsAction } from './lib/actions/list-tickets';
import { createTicketAction } from './lib/actions/create-ticket';
import { findContactAction } from './lib/actions/find-contact';
import { zohoDeskAiActions } from './lib/actions/ai';

export const piecesZohoDesk = createPiece({
	displayName: 'Zoho Desk',
	description: 'Helpdesk management software',
	auth: zohoDeskAuth,
	categories: [PieceCategory.CUSTOMER_SUPPORT],
	minimumSupportedRelease: '0.88.2',
	logoUrl: 'https://cdn.activepieces.com/pieces/zoho-desk.png',
	authors: ['volubile', 'kishanprmr'],
	actions: [
		listTicketsAction,
		createTicketAction,
		findContactAction,
		...zohoDeskAiActions,
		createCustomApiCallAction({
			baseUrl: (auth) => (auth ? zohoDeskClient.baseUrl({ auth }) : ''),
			auth: zohoDeskAuth,
			props: {
				url: {
					description: 'Full URL, or a path relative to https://desk.<your Location>/api/v1.',
					placeholder: '/tickets',
				},
			},
			authMapping: async (auth, propsValue) => {
				const orgId = propsValue['orgId'];
				const hasOrgId = (typeof orgId === 'string' && orgId !== '') || typeof orgId === 'number';
				return {
					Authorization: `Zoho-oauthtoken ${auth.access_token}`,
					...(hasOrgId ? { orgId: String(orgId) } : {}),
				};
			},
			extraProps: {
				orgId: zohoDeskProps.orgId({
					displayName: 'Organization',
					description: 'Sent as the orgId header; most Zoho Desk endpoints require it.',
					required: false,
				}),
			},
		}),
	],
	triggers: [],
});
