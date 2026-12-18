import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { villageAuth, VILLAGE_API_BASE_URL } from '../../common/auth';

export const listCompanies = createAction({
  auth: villageAuth,
  name: 'list_companies',
  classification: 'SEARCH',
  displayName: 'List Companies',
  description:
    'Browse the companies your network reaches best, ranked by connection strength, one page at a time.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read-only browse of the companies your network reaches best, ranked by connection strength, with optional connection-degree filtering. Use to enumerate companies you already have a path into; for criteria-based discovery use Search Companies. Cursor-paginated and safe to retry.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'filter',
      props: ['limit', 'connection_degrees'],
    },
  ],
  props: {
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Results per page, up to 100. Empty: 25.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    connection_degrees: Property.Array({
      displayName: 'Connection Degrees',
      description: 'Add 1 (direct), 2 or 3 to keep only those connection degrees.',
      required: false,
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
    const { cursor, limit, connection_degrees } = context.propsValue;

    const degrees = parseConnectionDegrees({ values: connection_degrees });

    const body: Record<string, unknown> = {};
    if (cursor) body['cursor'] = cursor;
    if (limit !== undefined) body['limit'] = limit;
    if (degrees.length > 0) body['connection_degrees'] = degrees;

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: `${VILLAGE_API_BASE_URL}/v2/companies`,
      headers: { Authorization: `Bearer ${context.auth.secret_text}` },
      body,
    });
    return response.body;
  },
});

function parseConnectionDegrees({ values }: { values: unknown }): number[] {
  if (!Array.isArray(values)) {
    return [];
  }
  return values
    .map((value) => String(value).trim())
    .filter((value) => value !== '')
    .map((value) => {
      const degree = Number(value);
      if (degree !== 1 && degree !== 2 && degree !== 3) {
        throw new Error('Connection Degrees accepts only 1, 2 or 3.');
      }
      return degree;
    });
}
