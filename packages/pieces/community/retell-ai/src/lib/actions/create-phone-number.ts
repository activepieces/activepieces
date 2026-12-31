import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { retellAiAuth } from '../common/auth';
import { apiKeyOf, retellApiCall } from '../common/client';
import { retellInput } from '../common/input';
import { agentIdDropdown, numberProviderDropdown } from '../common/props';
import { retellSchemas } from '../common/schemas';

export const createPhoneNumber = createAction({
  auth: retellAiAuth,
  name: 'create_phone_number',
  classification: 'WRITE',
  displayName: 'Create Phone Number',
  description: 'Buys a new phone number and assigns agents to it.',
  audience: 'human',
  aiMetadata: {
    description:
      'Buys a new Retell phone number (monthly fee) and binds inbound/outbound agents. Each run buys another number.',
    idempotent: false,
  },
  props: {
    nickname: Property.ShortText({
      displayName: 'Nickname',
      description: 'A name for this number, for your reference.',
      required: true,
      placeholder: 'Support line',
    }),
    numberInfo: Property.MarkDown({
      value: 'Set an area code or an exact number, not both.',
    }),
    areaCode: Property.Number({
      displayName: 'Area Code',
      description: '3-digit US area code, for example 415. Canadian area codes are not supported.',
      required: false,
      width: 'half',
    }),
    phoneNumber: Property.ShortText({
      displayName: 'Phone Number',
      description: 'Exact number to buy, in E.164 format.',
      required: false,
      placeholder: '+14155550123',
      width: 'half',
    }),
    countryCode: Property.StaticDropdown({
      displayName: 'Country',
      description: 'Country the number belongs to.',
      required: false,
      defaultValue: 'US',
      width: 'half',
      options: {
        options: [
          { label: 'United States', value: 'US' },
          { label: 'Canada', value: 'CA' },
        ],
      },
    }),
    numberProvider: numberProviderDropdown,
    tollFree: Property.Checkbox({
      displayName: 'Toll Free',
      description: 'Buy a toll-free number. These cost more.',
      required: false,
      defaultValue: false,
    }),
    inboundAgentId: agentIdDropdown({
      displayName: 'Inbound Agent',
      description: 'Agent that answers calls to this number.',
    }),
    inboundAgentVersion: Property.Number({
      displayName: 'Inbound Agent Version',
      description: 'Empty = the latest version.',
      required: false,
    }),
    inboundWebhookUrl: Property.ShortText({
      displayName: 'Inbound Webhook URL',
      description: 'URL Retell calls before each inbound call to set agent or variables.',
      required: false,
      placeholder: 'https://example.com/retell-inbound',
    }),
    outboundAgentId: agentIdDropdown({
      displayName: 'Outbound Agent',
      description: 'Agent that handles calls made from this number.',
    }),
    outboundAgentVersion: Property.Number({
      displayName: 'Outbound Agent Version',
      description: 'Empty = the latest version.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'number',
      display: 'section',
      label: 'Number',
      icon: 'tag',
      props: ['nickname', 'numberInfo', 'areaCode', 'phoneNumber', 'countryCode', 'numberProvider', 'tollFree'],
    },
    {
      key: 'inbound',
      display: 'section',
      label: 'Inbound Calls',
      icon: 'inbox',
      props: ['inboundAgentId', 'inboundAgentVersion', 'inboundWebhookUrl'],
    },
    {
      key: 'outbound',
      display: 'section',
      label: 'Outbound Calls',
      icon: 'send',
      props: ['outboundAgentId', 'outboundAgentVersion'],
    },
  ],
  outputSchema: retellSchemas.rawPhoneNumber,
  async run({ propsValue, auth }) {
    return retellApiCall({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.POST,
      path: '/create-phone-number',
      body: buildBuyNumberBody({
        inboundAgentId: propsValue.inboundAgentId,
        inboundAgentVersion: propsValue.inboundAgentVersion,
        outboundAgentId: propsValue.outboundAgentId,
        outboundAgentVersion: propsValue.outboundAgentVersion,
        areaCode: propsValue.areaCode,
        phoneNumber: propsValue.phoneNumber,
        nickname: propsValue.nickname,
        inboundWebhookUrl: propsValue.inboundWebhookUrl,
        numberProvider: propsValue.numberProvider,
        countryCode: propsValue.countryCode,
        tollFree: propsValue.tollFree,
      }),
    });
  },
});

export function buildBuyNumberBody(input: {
  inboundAgentId: unknown;
  inboundAgentVersion: unknown;
  outboundAgentId: unknown;
  outboundAgentVersion: unknown;
  areaCode: unknown;
  phoneNumber: unknown;
  nickname: unknown;
  inboundWebhookUrl: unknown;
  numberProvider: unknown;
  countryCode: unknown;
  tollFree: unknown;
}): Record<string, unknown> {
  const areaCode = retellInput.optionalInteger({ value: input.areaCode, label: 'Area Code', min: 100, max: 999 });
  const phoneNumber = retellInput.optionalE164({ value: input.phoneNumber, label: 'Phone Number' });
  if (areaCode !== undefined && phoneNumber !== undefined) {
    throw new Error('Set either Area Code or Phone Number, not both.');
  }
  const body: Record<string, unknown> = {};
  const inbound = retellInput.singleAgent({ agentId: input.inboundAgentId, version: input.inboundAgentVersion, label: 'Inbound Agent' });
  if (inbound !== undefined) {
    body['inbound_agents'] = inbound;
  }
  const outbound = retellInput.singleAgent({ agentId: input.outboundAgentId, version: input.outboundAgentVersion, label: 'Outbound Agent' });
  if (outbound !== undefined) {
    body['outbound_agents'] = outbound;
  }
  if (areaCode !== undefined) {
    body['area_code'] = areaCode;
  }
  if (phoneNumber !== undefined) {
    body['phone_number'] = phoneNumber;
  }
  const nickname = retellInput.optionalText(input.nickname);
  if (nickname !== undefined) {
    body['nickname'] = nickname;
  }
  const webhookUrl = retellInput.optionalText(input.inboundWebhookUrl);
  if (webhookUrl !== undefined) {
    body['inbound_webhook_url'] = webhookUrl;
  }
  const provider = retellInput.optionalText(input.numberProvider);
  if (provider !== undefined) {
    body['number_provider'] = provider;
  }
  const country = retellInput.optionalText(input.countryCode);
  if (country !== undefined) {
    body['country_code'] = country;
  }
  if (typeof input.tollFree === 'boolean') {
    body['toll_free'] = input.tollFree;
  }
  return body;
}
