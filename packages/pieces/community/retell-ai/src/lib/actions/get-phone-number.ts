import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { retellAiAuth } from '../common/auth';
import { apiKeyOf, retellApiCall } from '../common/client';
import { retellInput } from '../common/input';
import { retellSchemas } from '../common/schemas';

export const getPhoneNumber = createAction({
  auth: retellAiAuth,
  name: 'get_phone_number',
  classification: 'READ',
  displayName: 'Get Phone Number',
  description: 'Gets a phone number and the agents assigned to it.',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns one Retell phone number (E.164) with its nickname and the inbound/outbound agents bound to it. Use List Phone Numbers to discover numbers. Read-only.',
    idempotent: true,
  },
  props: {
    phoneNumber: Property.ShortText({
      displayName: 'Phone Number',
      description: 'The number, in E.164 format.',
      required: true,
      placeholder: '+14155550123',
    }),
  },
  outputSchema: retellSchemas.rawPhoneNumber,
  async run({ propsValue, auth }) {
    const phoneNumber = retellInput.e164({ value: propsValue.phoneNumber, label: 'Phone Number' });
    return retellApiCall({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.GET,
      path: `/get-phone-number/${encodeURIComponent(phoneNumber)}`,
      retryRateLimit: true,
    });
  },
});
