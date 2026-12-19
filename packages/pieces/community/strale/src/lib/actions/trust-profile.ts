import { createAction, Property } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  httpClient,
  HttpMethod,
} from '@activepieces/pieces-common';
import { straleAuth } from '../auth';

export const trustProfile = createAction({
  name: 'trust_profile',
  auth: straleAuth,
  displayName: 'Test Results',
  description:
    'Returns the latest automated test results for a capability or solution: tests passed and failed, pass rate, and response time. No API key required.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetch the latest automated test results for a Strale slug — tests passed and failed, pass rate, and average response time. Set the type to look up either an individual capability or a bundled solution. Read-only and idempotent; requires the target slug.',
    idempotent: true,
  },
  props: {
    slug: Property.ShortText({
      displayName: 'Capability Slug',
      description:
        'The slug of the capability to check (e.g. "sanctions-check", "iban-validate")',
      required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Type',
      description: 'Whether this is a capability or a bundled solution',
      required: false,
      defaultValue: 'capability',
      options: {
        options: [
          { label: 'Capability', value: 'capability' },
          { label: 'Solution', value: 'solution' },
        ],
      },
    }),
  },
  async run(context) {
    const { slug, type } = context.propsValue;
    const endpoint =
      type === 'solution'
        ? `/v1/public/ops/tests/solutions/${encodeURIComponent(slug)}`
        : `/v1/public/ops/tests/capabilities/${encodeURIComponent(slug)}`;
    const response = await httpClient.sendRequest({
      url: `https://api.strale.io${endpoint}`,
      method: HttpMethod.GET,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN as const,
        token: context.auth.secret_text,
      },
    });
    return response.body;
  },
});
