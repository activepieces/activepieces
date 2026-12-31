import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const listPeople = createAction({
  auth: villageAuth,
  name: 'list_people',
  classification: 'SEARCH',
  displayName: 'List People',
  description:
    'Get your network contacts ranked by connection strength, one page at a time. Free with Connection Degrees = 1 only; without that filter a call costs 1 Village credit, and other degrees cost 2 credits per 10 results.',
  audience: 'human',
  aiMetadata: {
    description:
      'Read-only browse of your own network contacts ranked by connection strength, with optional filtering by connection degree or current company domain. Use to enumerate who you already know; for criteria-based discovery beyond your contacts use Search People. Free with connection_degrees [1]; a call without a connection_degrees filter costs 1 credit, other degrees cost credits too. Cursor-paginated and safe to retry.',
    idempotent: true,
  },
  outputSchema: villageSchemas.listPeople,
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

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/people`,
      body,
    });
    return response;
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
