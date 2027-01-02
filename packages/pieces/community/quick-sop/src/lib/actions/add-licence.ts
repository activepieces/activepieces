import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const addLicenceAction = createAction({
  auth: quickSopAuth,
  name: 'add_licence',
  displayName: 'Add Licence or Certificate',
  description:
    "Adds a licence or certificate to a person's record. It replaces their current one with the same name (needs a read and write key).",
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      "Add or renew a licence or certificate (for example a forklift licence or first aid) on a person's record, with number, issuer and dates. Replaces the current one with the same name.",
    idempotent: true,
  },
  props: {
    personId: quickSopProps.personDropdown({ required: true, displayName: 'Person' }),
    name: Property.ShortText({ displayName: 'Licence Name', description: 'For example "Forklift licence".', required: true }),
    number: Property.ShortText({ displayName: 'Number', required: false }),
    issuer: Property.ShortText({ displayName: 'Issued By', required: false }),
    issuedOn: Property.DateTime({ displayName: 'Issued On', required: false }),
    expiresOn: Property.DateTime({ displayName: 'Expires On', required: false }),
    noExpiry: Property.Checkbox({ displayName: 'Does Not Expire', required: false, defaultValue: false }),
  },
  async run({ auth, propsValue }) {
    return quickSopClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/certificates',
      body: {
        personId: propsValue.personId,
        name: propsValue.name,
        number: propsValue.number,
        issuer: propsValue.issuer,
        issuedOn: toDay({ value: propsValue.issuedOn }),
        expiresOn: propsValue.noExpiry ? undefined : toDay({ value: propsValue.expiresOn }),
        noExpiry: propsValue.noExpiry ? true : undefined,
      },
    });
  },
});

function toDay({ value }: { value: string | undefined }): string | undefined {
  return value ? value.slice(0, 10) : undefined;
}
