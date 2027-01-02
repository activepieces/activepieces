import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from '../common/client';
import { enchargeProps } from '../common/props';

export const unsubscribePersonAction = createAction({
  auth: enchargeAuth,
  name: 'unsubscribe_person',
  displayName: 'Unsubscribe Person',
  description: 'Stop Encharge from sending any more email to a person',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Unsubscribes one person, found by email, user ID or Encharge ID, so Encharge sends them no more email. The person and their data stay. Safe to retry. To remove the person, use Archive Person.',
    idempotent: true,
  },
  props: {
    identifierType: enchargeProps.identifierType(),
    identifier: enchargeProps.identifier(),
  },
  async run({ auth, propsValue }) {
    const identity = enchargeApi.person({ by: propsValue.identifierType, value: propsValue.identifier });
    await enchargeApi.call({
      apiKey: auth.props.apiKey,
      method: HttpMethod.POST,
      path: '/people/unsubscribe',
      query: { [identity.key]: identity.value },
    });
    return { unsubscribed: true, found_by: identity.key, person: identity.value };
  },
});
