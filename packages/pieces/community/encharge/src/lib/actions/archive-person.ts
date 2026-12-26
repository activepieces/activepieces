import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from '../common/client';
import { enchargeProps } from '../common/props';

export const archivePersonAction = createAction({
  auth: enchargeAuth,
  name: 'archive_person',
  displayName: 'Archive Person',
  description: 'Archive a person in Encharge, or erase all their data for good',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Archives one person in Encharge: their data is kept, and Create or Update Person restores them. With Erase All Data Permanently it deletes the person and their data instead, for a GDPR request; that cannot be undone. To only stop emails, use Unsubscribe Person.',
    idempotent: false,
  },
  props: {
    identifierType: enchargeProps.identifierType(),
    identifier: enchargeProps.identifier(),
    erase: Property.Checkbox({
      displayName: 'Erase All Data Permanently',
      description:
        'Deletes the person and all their data instead of archiving them. Use it for a GDPR erasure request. It cannot be undone.',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const identity = enchargeApi.person({ by: propsValue.identifierType, value: propsValue.identifier });
    const erased = propsValue.erase === true;
    await enchargeApi.call({
      apiKey: auth.props.apiKey,
      method: HttpMethod.DELETE,
      path: '/people',
      query: { ...enchargeApi.peopleQuery(identity), ...(erased ? { force: 'true' } : {}) },
    });
    return { archived: true, erased, found_by: identity.key, person: identity.value };
  },
});
