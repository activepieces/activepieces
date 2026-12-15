import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall } from '../common/client';

interface BlotatoUserResponse {
  id?: string;
  subscriptionStatus?: string;
  subscriptionPlan?: string;
  isLegacyPlan?: boolean;
  numAccountSlots?: number;
  numDmSlots?: number;
}

export const getUser = createAction({
  auth: blotatoAuth,
  name: 'get_user',
  classification: 'READ',
  displayName: 'Get Connected User',
  description:
    'Retrieve the Blotato user ID, subscription plan, and slot limits for the connected workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns the Blotato user ID, subscription status, subscription plan, account slots, and DM slots for the authenticated workspace. Excludes sensitive credentials. Idempotent read.',
    idempotent: true,
  },
  props: {},
  async run(context) {
    const response = await blotatoApiCall<BlotatoUserResponse>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: '/users/me',
    });

    // Explicitly pick non-sensitive fields so API keys never leak into step output.
    const {
      id,
      subscriptionStatus,
      subscriptionPlan,
      isLegacyPlan,
      numAccountSlots,
      numDmSlots,
    } = response.body ?? {};

    return {
      id,
      subscriptionStatus,
      subscriptionPlan,
      isLegacyPlan,
      numAccountSlots,
      numDmSlots,
    };
  },
});
