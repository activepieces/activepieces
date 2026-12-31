import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';
import { campaignMonitorAuth } from '../auth';
import { clientId } from '../common/props';
import { suppressEmailsOutputSchema } from '../output-schemas';

export const suppressEmailsAction = createAction({
  auth: campaignMonitorAuth,
  name: 'suppress_emails',
  classification: 'WRITE',
  displayName: 'Add Emails to Suppression List',
  description: "Adds email addresses to a client's suppression list.",
  audience: 'both',
  aiMetadata: {
    description:
      'Adds one or more email addresses to a Campaign Monitor client suppression list, so campaigns from that client are not sent to them, except through lists whose unsubscribe setting is OnlyThisList, which ignore the suppression list; their subscriber records stay in place. Reverse with Remove Email from Suppression List. Idempotent: suppressing an address that is already suppressed changes nothing.',
    idempotent: true,
  },
  outputSchema: suppressEmailsOutputSchema,
  propertyGroups: [
    {
      key: 'emails',
      display: 'section',
      label: 'Emails to block',
      icon: 'users',
      props: ['clientId', 'emails'],
    },
  ],
  props: {
    clientId: clientId,
    emails: Property.Array({
      displayName: 'Email Addresses',
      description:
        'Blocked on every list, except lists with the unsubscribe setting "Only this list".',
      required: true,
    }),
  },
  async run({ propsValue, auth }) {
    const emails = propsValue.emails
      .map((email) => String(email).trim())
      .filter((email) => email.length > 0);
    if (emails.length === 0) {
      throw new Error('Provide at least one email address.');
    }
    await makeRequest({
      auth: { apiKey: auth.secret_text },
      method: HttpMethod.POST,
      path: `/clients/${propsValue.clientId}/suppress.json`,
      body: { EmailAddresses: emails },
    });
    return {
      success: true,
      emailAddresses: emails,
    };
  },
});
