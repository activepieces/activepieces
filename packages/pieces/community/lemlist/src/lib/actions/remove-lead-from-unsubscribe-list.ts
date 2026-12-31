import { createAction, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const removeLeadFromUnsubscribeList = createAction({
  auth: lemlistAuth,
  name: 'removeLeadFromUnsubscribeList',
  classification: 'WRITE',
  displayName: 'Remove Lead from Unsubscribe List',
  description:
    'Take an email off the unsubscribe list. Use only if they opted back in. People who clicked an unsubscribe link may stay blocked.',
  audience: 'both',
  aiMetadata: {
    description:
      'Removes an email from the team-wide unsubscribe (do-not-contact) list so lemlist campaigns can email that person again. Only use when the person explicitly opted back in: contacting someone who unsubscribed can break anti-spam and privacy law. People who unsubscribed themselves (link click, spam complaint) can stay blocked. Fails with not found when the email is not on the list. Idempotent in effect: the email stays off the list.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Lead Email',
      placeholder: 'jane@acme.com',
      required: true,
    }),
  },
  outputSchema: lemlistSchemas.unsubscribe,
  async run({ auth, propsValue }) {
    return lemlistLeads.removeFromUnsubscribes({ apiKey: auth.secret_text, email: propsValue.email });
  },
});
