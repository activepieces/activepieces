import { createCustomApiCallAction } from '@activepieces/pieces-common';
import {
  PieceAuth,
  Property,
  createPiece,
} from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { getContactFromID } from './lib/actions/get-contact-from-id';
import { getTicketStatus } from './lib/actions/get-ticket-status';
import { getTickets } from './lib/actions/get-tickets';
import { getContacts } from './lib/actions/get-contacts';
import { getAllTicketsByStatus } from './lib/actions/get-all-tickets-by-status';

export const freshdeskAuth = PieceAuth.CustomAuth({
  props: {
    base_url: Property.ShortText({
      displayName: 'Base URL',
      description: 'Your Freshdesk address, starting with https://',
      placeholder: 'https://yourcompany.freshdesk.com',
      required: true,
    }),
    access_token: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'Found in Freshdesk under Profile Settings > View API key.',
      required: true,
    }),
  },
  description: `Connect your Freshdesk account:

1. Log in to Freshdesk and copy the start of the address, for example **https://yourcompany.freshdesk.com**.
2. Click your profile picture in the top right and open **Profile Settings**.
3. Click **View API key** on the right and complete the captcha.
4. Copy the key and paste it below.`,
  required: true,
});

export const freshdesk = createPiece({
  displayName: 'Freshdesk',
  description: 'Customer support software',
  minimumSupportedRelease: '0.88.2',

  logoUrl: 'https://cdn.activepieces.com/pieces/freshdesk.png',
  categories: [PieceCategory.CUSTOMER_SUPPORT],
  authors: ["buttonsbond","kishanprmr","MoShizzle","AbdulTheActivePiecer","abuaboud","Talaljaber"],
  auth: freshdeskAuth,
  actions: [
    getTickets,
    getContactFromID,
    getTicketStatus,
    getContacts,
    getAllTicketsByStatus,
    createCustomApiCallAction({
     baseUrl: (auth) => (auth?.props.base_url ?? ''),
      auth: freshdeskAuth,
      props: {
        url: {
          description: 'Full URL, or a path relative to your Freshdesk address.',
          placeholder: '/api/v2/tickets',
        },
      },
      authMapping: async (auth) => ({
        Authorization: (auth.props.access_token),
      }),
    }),
  ],
  triggers: [],
});
