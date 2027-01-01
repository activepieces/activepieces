import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi } from '../common/client';
import { flattenRecord } from '../common/output';
import { billionverifyProps } from '../common/props';

export const verifyEmailAction = createAction({
  auth: billionverifyAuth,
  name: 'verify_email',
  classification: 'READ',
  displayName: 'Verify Email',
  description:
    'Verify one email address in real time and get its status, reason and domain details.',
  audience: 'both',
  aiMetadata: {
    description:
      'Verifies a single email address in real time and returns its status (valid, invalid, catchall, role, disposable, risky or unknown), the reason, deliverability flags and domain details. Use Verify Emails for up to 50 addresses at once and Verify Email File for larger lists. Uses 1 credit unless the status is unknown; safe to retry.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The email address to verify, e.g. jane@example.com.',
      required: true,
    }),
    checkSmtp: billionverifyProps.checkSmtp,
    forceRefresh: billionverifyProps.forceRefresh,
    includeDomainReputation: billionverifyProps.includeDomainReputation,
  },
  async run(context) {
    const { email, checkSmtp, forceRefresh, includeDomainReputation } =
      context.propsValue;
    const result = await billionverifyApi.send<Record<string, unknown>>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/verify/single',
      body: {
        email: email.trim(),
        check_smtp: checkSmtp ?? undefined,
        force_refresh: forceRefresh ?? undefined,
        include_domain_reputation: includeDomainReputation ?? undefined,
      },
    });
    return flattenRecord(result);
  },
});
