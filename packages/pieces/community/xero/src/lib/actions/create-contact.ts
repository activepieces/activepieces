import { createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { props } from '../common/props';
import { xeroAuth } from '../..';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroCreateContact = createAction({
  auth: xeroAuth,
  name: 'xero_create_contact',
  classification: 'WRITE',
  description: 'Creates a contact, or updates one when Contact ID is filled.',
  displayName: 'Create or Update Contact',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new Xero contact (customer or supplier) or update an existing one when a contact ID is supplied. Pick this to maintain the contact record that invoices, bills, and payments attach to. Supplying an existing contact ID updates that record in place (idempotent on a fixed ID); omitting it creates a new contact each call, so de-duplicate by looking the contact up first.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.contactEnvelope,
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_id(false),
    name: props.contact_name(true),
    email: props.contact_email(false),
  },
  propertyGroups: [
    {
      key: 'contact',
      display: 'section',
      label: 'Contact',
      icon: 'user',
      props: ['tenant_id', 'contact_id', 'name', 'email'],
    },
  ],
  async run(context) {
    const { name, email, contact_id, tenant_id } = context.propsValue;
    const body = {
      Contacts: [
        {
          Name: name,
          EmailAddress: email,
        },
      ],
    };
    const url = 'https://api.xero.com/api.xro/2.0/Contacts';

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url: contact_id ? `${url}/${contact_id}` : url,
      body,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.auth.access_token,
      },
      headers: {
        'Xero-Tenant-Id': tenant_id,
      },
    };

    const result = await httpClient.sendRequest(request);

    if (result.status === 200) {
      return result.body;
    }

    return result;
  },
});
