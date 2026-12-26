import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { sendpulseApiCall } from '../common/client';
import { sendpulseAuth } from '../common/auth';
import { mailingListDropdown } from '../common/props';

export const unsubscribeUserAction = createAction({
  auth: sendpulseAuth,
  name: 'unsubscribe-user',
  classification: 'DESTRUCTIVE',
  displayName: 'Unsubscribe User',
  description: 'Unsubscribe email addresses from a mailing list.',
  audience: 'both',
  aiMetadata: { description: 'Unsubscribes one or more email addresses (up to 100 per call) from a single specified SendPulse mailing list, leaving them in other lists. Use to opt contacts out of one list rather than purge them account-wide. Idempotent — repeating leaves the same contacts unsubscribed from that list.', idempotent: true },
  props: {
    mailingListId: mailingListDropdown,
    emails: Property.Array({
      displayName: 'Email Addresses',
      description: 'Up to 100 addresses, one per row.',
      required: true,
    }),
  },

  async run(context) {
    const { mailingListId, emails } = context.propsValue;

    if (emails.length === 0) {
      throw new Error('At least one email address is required');
    }

    if (emails.length > 100) {
      throw new Error('Maximum 100 email addresses allowed per request');
    }

    const addresses = emails.map((email) => String(email));
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmails = addresses.filter((email) => !emailRegex.test(email));

    if (invalidEmails.length > 0) {
      throw new Error(`Invalid email format(s): ${invalidEmails.join(', ')}`);
    }

    const body = { emails: addresses };

    try {
      const result = await sendpulseApiCall<{ result: boolean }>({
        method: HttpMethod.DELETE,
        auth: context.auth.props,
        resourceUri: `/addressbooks/${mailingListId}/emails`,
        body,
      });

      if (result.result) {
        return {
          success: true,
          message: `${emails.length} subscriber(s) unsubscribed successfully`,
          unsubscribed: addresses,
          mailingListId,
          count: emails.length,
        };
      } else {
        throw new Error('Unsubscription failed - API returned failure');
      }
    } catch (error: unknown) {
      throw new Error(`Failed to unsubscribe users: ${messageOf(error)}`);
    }
  },
});

function messageOf(error: unknown): string {
  return (error instanceof Error && error.message) || 'Unknown error';
}
