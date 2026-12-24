import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const updateReferralStatus = createAction({
  name: 'update-referral-status',
  classification: 'DESTRUCTIVE',
  auth: talkableAuth,
  displayName: 'Update referral status',
  description: 'You can void or approve referral',
  audience: 'both',
  aiMetadata: { description: 'Set the status of a referral tied to a purchase/event origin in Talkable to either "approved" or "voided", identified by its origin slug (the order number of a purchase, or event_category:event_number for an event). Use to manually approve a pending referral reward or void a fraudulent/invalid one. Idempotent: re-applying the same status leaves it unchanged; origin slug and a status of approved or voided are required.', idempotent: true },
  props: {
    origin_slug: Property.ShortText({
      displayName: 'Order or event number',
      description: 'The order number of a purchase, for example 1001. For an event: event_category:event_number, for example newsletter_subscription:42.',
      required: true,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description:
        'Select referral status. Only "approved" or "voided" are accepted',
      required: true,
      options: {
        options: [
          { label: 'approved', value: 'approved' },
          { label: 'voided', value: 'voided' },
        ],
      },
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    const { origin_slug, status } = context.propsValue;
    if (status !== 'approved' && status !== 'voided') {
      throw new Error('Status must be "approved" or "voided".');
    }
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.PUT,
      path: ['origins', origin_slug, 'referral'],
      body: { site_slug: site, data: { status } },
    });
  },
});
