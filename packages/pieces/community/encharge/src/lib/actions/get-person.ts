import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi, EnchargeApiError } from '../common/client';
import { enchargeProps } from '../common/props';

export const getPersonAction = createAction({
  auth: enchargeAuth,
  name: 'get_person',
  displayName: 'Get Person',
  description: 'Look up one person by email, user ID or Encharge ID',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns one person from Encharge with all their fields and tags, looked up by email, user ID or Encharge ID. When nobody matches it does not fail: it returns Found as false, so a flow can branch on it. To list many people, use Find People in Segment.',
    idempotent: true,
  },
  props: {
    identifierType: enchargeProps.identifierType(),
    identifier: enchargeProps.identifier(),
  },
  async run({ auth, propsValue }) {
    const identity = enchargeApi.person({ by: propsValue.identifierType, value: propsValue.identifier });
    const body = await enchargeApi
      .call({
        apiKey: auth.props.apiKey,
        method: HttpMethod.GET,
        path: '/people',
        query: enchargeApi.peopleQuery(identity),
      })
      .catch((error: unknown) => {
        if (error instanceof EnchargeApiError && error.status === 404) {
          return undefined;
        }
        throw error;
      });
    const found = enchargeApi.records(enchargeApi.isRecord(body) ? body['users'] : undefined)[0];
    return found === undefined ? { found: false } : { found: true, ...enchargeApi.flat({ value: found }) };
  },
});
