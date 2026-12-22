import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { sendpulseApiCall } from '../common/client';
import { sendpulseAuth } from '../common/auth';
import { mailingListDropdown } from '../common/props';

export const addSubscriberAction = createAction({
  auth: sendpulseAuth,
  name: 'add-subscriber',
  classification: 'WRITE',
  displayName: 'Add Subscriber',
  description: 'Add a subscriber to a mailing list.',
  audience: 'both',
  aiMetadata: { description: 'Adds an email contact to a specific SendPulse mailing list (address book), optionally attaching subscriber variables (e.g. name, phone) and numeric tag IDs. Use to enroll a new contact into a list; requires the target mailing list ID and a valid email. Not idempotent — each call re-submits the contact to the list.', idempotent: false },
  props: {
    mailingListId: mailingListDropdown,
    email: Property.ShortText({
      displayName: 'Email Address',
      description: "The subscriber's email address.",
      placeholder: 'subscriber@example.com',
      required: true,
    }),
    variables: Property.Object({
      displayName: 'Variables',
      description: 'Custom field names and values, such as name or phone.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tag IDs',
      description: 'Numeric IDs of tags to add to the subscriber.',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber', icon: 'user', props: ['mailingListId', 'email'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'tag', props: ['variables', 'tags'] },
  ],

  async run(context) {
    const { mailingListId, email, variables, tags } = context.propsValue;

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new Error(`Invalid email format: ${email}`);
    }

    const hasVariables = variables !== undefined && Object.keys(variables).length > 0;
    const emailObject: { email: string; variables?: Record<string, unknown> } = hasVariables
      ? { email, variables }
      : { email };

    const tagNumbers = tags && tags.length > 0 ? toTagNumbers(tags) : undefined;

    const requestBody: { emails: { email: string; variables?: Record<string, unknown> }[]; tags?: number[] } = {
      emails: [emailObject],
      ...(tagNumbers ? { tags: tagNumbers } : {}),
    };

    try {
      const result = await sendpulseApiCall<{ result: boolean }>({
        method: HttpMethod.POST,
        auth: context.auth.props,
        resourceUri: `/addressbooks/${mailingListId}/emails`,
        body: requestBody,
      });

      if (result.result === true) {
        return {
          success: true,
          message: 'Subscriber added successfully',
          email,
          variables: variables || {},
          mailingListId,
          tags: tagNumbers || [],
        };
      }

      throw new Error('SendPulse API returned failure');
    } catch (error: unknown) {
      throw new Error(`Failed to add subscriber: ${messageOf(error)}`);
    }
  },
});

function toTagNumbers(tags: unknown[]): number[] {
  return tags.map((tag) => {
    const num = Number(tag);
    if (isNaN(num)) {
      throw new Error(`Invalid tag ID: ${String(tag)}. Tag IDs must be numbers.`);
    }
    return num;
  });
}

function messageOf(error: unknown): string {
  return (error instanceof Error && error.message) || 'Unknown error';
}
