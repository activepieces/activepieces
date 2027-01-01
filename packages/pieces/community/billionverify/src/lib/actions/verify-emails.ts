import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi } from '../common/client';
import { flattenRecord, flattenRows } from '../common/output';
import { billionverifyProps, MAX_BULK_EMAILS } from '../common/props';

export const verifyEmailsAction = createAction({
  auth: billionverifyAuth,
  name: 'verify_emails',
  classification: 'READ',
  displayName: 'Verify Emails',
  description: `Verify up to ${MAX_BULK_EMAILS} email addresses in one request.`,
  audience: 'both',
  aiMetadata: {
    description: `Verifies up to ${MAX_BULK_EMAILS} email addresses in one synchronous request and returns one result row per address plus totals. Use Verify Email for a single address and Verify Email File for larger lists. Uses 1 credit per address unless its status is unknown; safe to retry.`,
    idempotent: true,
  },
  props: {
    emails: Property.Array({
      displayName: 'Emails',
      description: `The email addresses to verify, at most ${MAX_BULK_EMAILS}. An item can also hold several addresses separated by commas, semicolons or new lines.`,
      required: true,
    }),
    checkSmtp: billionverifyProps.checkSmtp,
    forceRefresh: billionverifyProps.forceRefresh,
    includeDomainReputation: billionverifyProps.includeDomainReputation,
  },
  async run(context) {
    const { checkSmtp, forceRefresh, includeDomainReputation } =
      context.propsValue;
    const emails = (context.propsValue.emails ?? [])
      .flatMap((item) => String(item ?? '').split(/[\s,;]+/))
      .map((email) => email.trim())
      .filter((email) => email.length > 0);
    if (emails.length === 0) {
      throw new Error('Provide at least one email address.');
    }
    if (emails.length > MAX_BULK_EMAILS) {
      throw new Error(
        `At most ${MAX_BULK_EMAILS} email addresses can be verified per request; ${emails.length} were provided. Use Verify Email File for larger lists.`
      );
    }
    const { results, ...totals } = await billionverifyApi.send<{
      results?: Record<string, unknown>[];
      [key: string]: unknown;
    }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/verify/bulk',
      body: {
        emails,
        check_smtp: checkSmtp ?? undefined,
        force_refresh: forceRefresh ?? undefined,
        include_domain_reputation: includeDomainReputation ?? undefined,
      },
    });
    return {
      ...flattenRecord(totals),
      results: flattenRows(results ?? []),
    };
  },
});
