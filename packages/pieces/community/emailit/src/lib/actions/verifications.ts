import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

function parseEmailArray(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\n,]/)
      : [];
  const emails = raw
    .flatMap((item) => (typeof item === 'string' ? item.split(/[\n,]/) : []))
    .map((item) => item.trim())
    .filter((item) => item !== '');
  if (emails.length === 0) {
    throw new Error('Provide at least one email address to verify.');
  }
  if (emails.length > 10_000) {
    throw new Error(`A verification list accepts at most 10,000 addresses (got ${emails.length}).`);
  }
  return emails;
}

export const createVerificationListAction = createAction({
  auth: emailitAuth,
  name: 'create_verification_list',
  displayName: 'Create Bulk Email Verification List',
  description: 'Submit a list of up to 10,000 email addresses for full SMTP verification.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a bulk email verification list via POST /v2/email-verification-lists and dispatches full SMTP verification jobs for up to 10,000 addresses. Consumes verification credits and is not idempotent. Needs a Full Access key.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.verificationList,
  propertyGroups: [
    { key: 'list', display: 'section', label: 'Verification List', icon: 'inbox', props: ['name', 'emails'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'List Name', placeholder: 'Q4 Import Cleanup', required: true }),
    emails: Property.Array({
      displayName: 'Email Addresses',
      description: 'Array of email addresses to verify (up to 10,000).',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/email-verification-lists',
      body: {
        name: emailitValues.requiredText({ value: propsValue.name, label: 'List Name' }),
        emails: parseEmailArray(propsValue.emails),
      },
      redactBody: true,
    });
  },
});

export const getVerificationListAction = createAction({
  auth: emailitAuth,
  name: 'get_verification_list',
  displayName: 'Get Bulk Email Verification List',
  description: 'Check progress and summary stats for a bulk email verification list.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Retrieves the status, counts, and breakdown statistics of a bulk email verification list via GET /v2/email-verification-lists/{id}. Safe to poll and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.verificationList,
  propertyGroups: [
    { key: 'list', display: 'section', label: 'Verification List', icon: 'inbox', props: ['list_id'] },
  ],
  props: {
    list_id: Property.ShortText({ displayName: 'Verification List ID', placeholder: 'evl_2xGk7Lr3XcB8pQ1w', required: true }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.list_id, label: 'Verification List ID' });
    return emailitClient.request({ auth, method: HttpMethod.GET, path: `/email-verification-lists/${segment}` });
  },
});

export const getVerificationListResultsAction = createAction({
  auth: emailitAuth,
  name: 'get_verification_list_results',
  displayName: 'Get Bulk Email Verification Results',
  description: 'Fetch per-address verification outcomes for a bulk email verification list.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of individual email verification results for a bulk verification list via GET /v2/email-verification-lists/{id}/results, optionally filtered by result category (safe, invalid, disposable, etc.). Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.verificationListResults,
  propertyGroups: [
    { key: 'results', display: 'section', label: 'List & Filters', icon: 'filter', props: ['list_id', 'result', 'limit', 'page'] },
  ],
  props: {
    list_id: Property.ShortText({ displayName: 'Verification List ID', placeholder: 'evl_2xGk7Lr3XcB8pQ1w', required: true }),
    result: Property.StaticDropdown<'any' | 'safe' | 'invalid' | 'disposable' | 'disabled' | 'inbox_full' | 'role' | 'unknown'>({
      displayName: 'Result Filter',
      required: false,
      defaultValue: 'any',
      options: {
        disabled: false,
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Safe', value: 'safe' },
          { label: 'Invalid', value: 'invalid' },
          { label: 'Disposable', value: 'disposable' },
          { label: 'Disabled', value: 'disabled' },
          { label: 'Inbox Full', value: 'inbox_full' },
          { label: 'Role Account', value: 'role' },
          { label: 'Unknown', value: 'unknown' },
        ],
      },
    }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.list_id, label: 'Verification List ID' });
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/email-verification-lists/${segment}/results`,
      query: {
        result: propsValue.result && propsValue.result !== 'any' ? propsValue.result : undefined,
        limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});
