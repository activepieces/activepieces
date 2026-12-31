import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const listCompanies = createAction({
  auth: villageAuth,
  name: 'list_companies',
  classification: 'SEARCH',
  displayName: 'List Companies',
  description:
    'Browse the companies your network reaches best, ranked by connection strength, one page at a time. Free with Connection Degrees = 1 only; without that filter a call costs 1 Village credit, and other degrees cost 2 credits per 10 results.',
  audience: 'human',
  aiMetadata: {
    description:
      'Read-only browse of the companies your network reaches best, ranked by connection strength, with optional connection-degree filtering. Use to enumerate companies you already have a path into; for criteria-based discovery use Search Companies. Free with connection_degrees [1]; a call without a connection_degrees filter costs 1 credit, other degrees cost credits too. Cursor-paginated and safe to retry.',
    idempotent: true,
  },
  outputSchema: villageSchemas.listCompanies,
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

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/v2/companies`,
      body,
    });
    return response;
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
