import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';
import { campaignMonitorAuth } from '../auth';
import { clientId, smartEmailId } from '../common/props';
import { sendSmartEmailOutputSchema } from '../output-schemas';

export const sendSmartEmailAction = createAction({
  auth: campaignMonitorAuth,
  name: 'send_smart_email',
  classification: 'WRITE',
  displayName: 'Send Smart Transactional Email',
  description: 'Sends a smart transactional email to one or more recipients.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sends an existing Campaign Monitor smart transactional email template to the given recipients, filling its variables from Data, and returns one message ID per recipient. Choose this for one-off transactional sends such as receipts or password resets. Not idempotent: each call sends the email again.',
    idempotent: false,
  },
  outputSchema: sendSmartEmailOutputSchema,
  propertyGroups: [
    {
      key: 'smartEmail',
      display: 'section',
      label: 'Smart Email',
      icon: 'inbox',
      props: ['clientId', 'smartEmailId', 'data'],
    },
    {
      key: 'recipients',
      display: 'section',
      label: 'Recipients',
      icon: 'users',
      props: ['to', 'cc', 'bcc', 'consentToTrack'],
    },
  ],
  props: {
    clientId: clientId,
    smartEmailId: smartEmailId,
    data: Property.Json({
      displayName: 'Data',
      description: 'Values for the variables in the smart email, as JSON.',
      required: false,
      defaultValue: {},
    }),
    to: Property.Array({
      displayName: 'To',
      description:
        'jane@example.com or Jane Doe <jane@example.com>. Up to 25 people across To, Cc and Bcc.',
      required: true,
    }),
    cc: Property.Array({
      displayName: 'Cc',
      required: false,
    }),
    bcc: Property.Array({
      displayName: 'Bcc',
      required: false,
    }),
    consentToTrack: Property.StaticDropdown({
      displayName: 'Consent to Track',
      description: "Applies to every recipient, in all of the client's lists.",
      required: true,
      defaultValue: 'Unchanged',
      display: 'cards',
      options: {
        options: [
          { label: 'Yes', value: 'Yes', description: 'Allow tracking' },
          { label: 'No', value: 'No', description: 'No tracking' },
          { label: 'Unchanged', value: 'Unchanged', description: 'Keep as is' },
        ],
      },
    }),
    addRecipientsToList: Property.Checkbox({
      displayName: 'Add Recipients to List',
      description: 'Uses the list set on the smart email.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run({ propsValue, auth }) {
    const to = toAddressList(propsValue.to);
    if (to.length === 0) {
      throw new Error('Add at least one recipient in To.');
    }
    const cc = toAddressList(propsValue.cc);
    const bcc = toAddressList(propsValue.bcc);
    const response = await makeRequest<
      {
        MessageID: string;
        Recipient: string;
        Status: string;
      }[]
    >({
      auth: { apiKey: auth.secret_text },
      method: HttpMethod.POST,
      path: `/transactional/smartEmail/${propsValue.smartEmailId}/send`,
      body: {
        To: to,
        CC: cc.length > 0 ? cc : undefined,
        BCC: bcc.length > 0 ? bcc : undefined,
        Data: propsValue.data ?? {},
        AddRecipientsToList: propsValue.addRecipientsToList ?? false,
        ConsentToTrack: propsValue.consentToTrack,
      },
    });
    return response.body;
  },
});

function toAddressList(value: unknown[] | undefined) {
  return (value ?? [])
    .map((item) => String(item ?? '').trim())
    .filter((item) => item.length > 0);
}
