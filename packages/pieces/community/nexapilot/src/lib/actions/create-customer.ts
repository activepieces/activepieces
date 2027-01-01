import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { nexapilotAuth } from '../auth';
import { nexapilotRequest } from '../common/client';

export const createCustomerAction = createAction({
  auth: nexapilotAuth,
  name: 'nexapilot_create_customer',
  displayName: 'Create Customer',
  description: 'Create a new B2B customer contact in NexaPilot.',
  props: {
    name: Property.ShortText({
      displayName: 'Contact Name',
      required: true,
    }),
    company: Property.ShortText({
      displayName: 'Company Name',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Billing Email',
      required: false,
    }),
    phone: Property.ShortText({
      displayName: 'Phone (WhatsApp / SMS)',
      description: 'Include country code in E.164 format (e.g. +14155551234).',
      required: false,
    }),
    notes: Property.LongText({
      displayName: 'Internal Notes',
      required: false,
    }),
  },
  async run(context) {
    const { name, company, email, phone, notes } = context.propsValue;
    return nexapilotRequest({
      apiKey: context.auth,
      method: HttpMethod.POST,
      path: '/v1/customers',
      body: {
        name,
        ...(company ? { company } : {}),
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
        ...(notes ? { notes } : {}),
      },
    });
  },
});
