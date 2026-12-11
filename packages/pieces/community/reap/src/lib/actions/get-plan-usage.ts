import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';

export const getPlanUsageAction = createAction({
  auth: reapAuth,
  name: 'get_plan_usage',
  displayName: 'Get Plan Usage',
  description: 'See the plan of the workspace and how many credits are left',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads the Reap plan, the media and AI credits used and left, how many projects may run at once and when the credits reset. Use it before starting projects to check there are enough credits. Safe to repeat.',
    idempotent: true,
  },
  props: {},
  async run({ auth }) {
    const usage = await reapApi.call({ apiKey: auth.secret_text, method: HttpMethod.GET, path: '/get-plan-usage' });
    return reapApi.row({
      value: usage,
      fields: ['plan', 'maxConcurrentProjects', 'projectRetentionDays', 'resetsOn'],
      nested: {
        mediaCredits: CREDIT_FIELDS,
        aiCredits: CREDIT_FIELDS,
        autoTopUp: ['enabled', 'active', 'creditsPerTopUp', 'minimumCredits', 'monthlyLimit', 'usedThisMonth', 'turnedOffReason'],
      },
    });
  },
});

const CREDIT_FIELDS = ['total', 'used', 'remaining'];
