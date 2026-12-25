import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { talkableAuth } from '../../common/auth';
import { talkableClient } from '../../common/client';

export const claimOffer = createAction({
  name: 'claim-offer',
  classification: 'WRITE',
  auth: talkableAuth,
  displayName: 'Share and claim offer',
  description: "Using this action, you can share and get a friend's reward",
  audience: 'both',
  aiMetadata: { description: 'Create an offer claim in Talkable on behalf of an advocate sharing a campaign with a friend, generating the friend\'s referral reward. Use to programmatically trigger a share-and-claim within a referral campaign; requires advocate email, friend email, and the campaign tag. Not idempotent: each call creates a new offer claim.', idempotent: false },
  props: {
    advocate_email: Property.ShortText({
      displayName: 'Advocate email',
      description: "Example : advocate@example.com",
      required: true,
    }),
    friend_email: Property.ShortText({
      displayName: 'Friend email',
      description: "Example : friend@example.com",
      required: true,
    }),
    campaign_tag: Property.ShortText({
      displayName: 'Campaign tag',
      description: "Example : invite",
      required: true,
    }),
  },
  async run(context) {
    const { site, api_key } = context.auth.props;
    const { advocate_email, friend_email, campaign_tag } = context.propsValue;
    return talkableClient.request({
      auth: { api_key },
      method: HttpMethod.POST,
      path: ['offer_claims'],
      body: { site_slug: site, advocate_email, friend_email, campaign_tag },
    });
  },
});
