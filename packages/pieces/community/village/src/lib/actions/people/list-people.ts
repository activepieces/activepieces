import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const listPeople = createAction({
  auth: villageAuth,
  name: 'list_people',
  classification: 'SEARCH',
  displayName: 'List People',
  description:
    'Get your network contacts ranked by connection strength, one page at a time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only browse of your own network contacts ranked by connection strength, with optional filtering by connection degree or current company domain. Use to enumerate who you already know; for criteria-based discovery beyond your contacts use Search People. Cursor-paginated and safe to retry.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['company_domain', 'connection_degrees'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit'],
    },
  ],
  props: {
    company_domain: Property.ShortText({
      displayName: 'Company Domain',
      description: 'Only people whose current company has this domain.',
      placeholder: 'google.com',
      required: false,
    }),
    connection_degrees: Property.Array({
      displayName: 'Connection Degrees',
      description:
        'Add 1 (direct), 2 or 3 to keep only those connection degrees.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 100.',
      required: false,
      defaultValue: 25,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: "Next-page cursor from the previous run's output.",
      placeholder: 'Leave empty for the first page',
      required: false,
      advanced: true,
    }),
  },
  async run(context) {
    const { cursor, limit, connection_degrees, company_domain } = context.propsValue;

    const body: Record<string, unknown> = {};
    if (cursor) body['cursor'] = cursor;
    if (limit !== undefined) body['limit'] = limit;
    if (Array.isArray(connection_degrees)) {
      const degrees = parseDegrees({ values: connection_degrees });
      if (degrees.length > 0) body['connection_degrees'] = degrees;
    }
    if (company_domain) body['company_domain'] = company_domain;

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/people`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body,
    });
    return response.body;
  },
});

const ALLOWED_DEGREES = [1, 2, 3];

function parseDegrees({ values }: { values: unknown[] }): number[] {
  return values
    .map((value) => String(value).trim())
    .filter((value) => value !== '')
    .map((value) => {
      const degree = Number(value);
      if (!ALLOWED_DEGREES.includes(degree)) {
        throw new Error('Connection Degrees accepts only 1, 2 or 3.');
      }
      return degree;
    });
}
