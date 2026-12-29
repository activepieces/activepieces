import { stripeClient } from '../../../common/client';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeAuth } from '../../../auth';

import { creditNoteOutputSchema } from '../../../output-schemas';
export const stripeVoidCreditNote = createAction({
  name: 'void_credit_note',
  classification: 'DESTRUCTIVE',
  auth: stripeAuth,
  displayName: 'Void Credit Note (Agent)',
  description: 'Void a credit note.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Voids a Stripe credit note, reversing the credit/refund it represented. Not idempotent: it errors if the credit note is already void.',
    idempotent: false,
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
      method: HttpMethod.POST,
      path: `/credit_notes/${credit_note_id}/void`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: {},
    });

    return response;
  },
});
