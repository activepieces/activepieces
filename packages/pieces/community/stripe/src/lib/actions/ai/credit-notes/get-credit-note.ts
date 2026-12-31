import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { creditNoteOutputSchema } from '../../../output-schemas';
export const stripeGetCreditNote = createAction({
  name: 'get_credit_note',
  classification: 'READ',
  auth: stripeAuth,
  displayName: 'Get Credit Note (Agent)',
  description: 'Retrieve a credit note by its ID.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Fetches a single credit note by its ID (e.g., cn_...), including its line items. Use List Credit Notes to discover IDs. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    credit_note_id: Property.ShortText({
      displayName: 'Credit Note ID',
      description:
        'The credit note ID (e.g., cn_...). Obtain it from List Credit Notes.',
      required: true,
    }),
  },
  outputSchema: creditNoteOutputSchema,
  async run(context) {
    const { credit_note_id } = context.propsValue;
    const response = await stripeClient.request({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/credit_notes/${credit_note_id}`,
    });
    return response;
  },
});
