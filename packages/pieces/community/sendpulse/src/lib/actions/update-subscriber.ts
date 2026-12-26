import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { sendpulseApiCall } from '../common/client';
import { sendpulseAuth } from '../common/auth';
import { mailingListDropdown } from '../common/props';

export const updateSubscriberAction = createAction({
  auth: sendpulseAuth,
  name: 'update-subscriber',
  classification: 'WRITE',
  displayName: 'Update Subscriber',
  description: "Update a subscriber's phone or variables in a mailing list.",
  audience: 'both',
  aiMetadata: { description: "Updates an existing subscriber, identified by email, within a specific SendPulse mailing list by setting their phone number and/or one or more variables (custom fields) to new values. Use to overwrite a contact's details; at least one of phone or variables must be supplied. Idempotent — repeating with the same values leaves the contact unchanged.", idempotent: true },
  props: {
    mailingListId: mailingListDropdown,
    email: Property.ShortText({
      displayName: 'Email Address',
      description: "The subscriber's email address.",
      placeholder: 'subscriber@example.com',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value. Fill in Phone Number, Variables or both.',
      variant: MarkdownVariant.INFO,
    }),
    phone: Property.ShortText({
      displayName: 'Phone Number',
      description: 'The new phone number, with country code.',
      placeholder: '+14155550123',
      required: false,
    }),
    variables: Property.Object({
      displayName: 'Variables',
      description: 'Custom field names and new values.',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'subscriber', display: 'section', label: 'Subscriber', icon: 'user', props: ['mailingListId', 'email'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['changesInfo', 'phone', 'variables'] },
  ],

  async run(context) {
    const { mailingListId, email, phone, variables } = context.propsValue;

    const results: UpdateResult[] = [];
    let hasUpdates = false;

    if (phone) {
      try {
        const phoneResult = await sendpulseApiCall<{ result: boolean }>({
          method: HttpMethod.PUT,
          auth: context.auth.props,
          resourceUri: `/addressbooks/${mailingListId}/phone`,
          body: { email, phone },
        });

        if (phoneResult.result) {
          results.push({ type: 'phone', success: true, value: phone });
          hasUpdates = true;
        } else {
          results.push({ type: 'phone', success: false, error: 'API returned failure' });
        }
      } catch (error: unknown) {
        results.push({ type: 'phone', success: false, error: messageOf(error) });
      }
    }

    if (variables && Object.keys(variables).length > 0) {
      const variableUpdates = Object.entries(variables).map(([name, value]) => ({
        name,
        value: String(value),
      }));

      try {
        const variableResult = await sendpulseApiCall<{ result: boolean }>({
          method: HttpMethod.POST,
          auth: context.auth.props,
          resourceUri: `/addressbooks/${mailingListId}/emails/variable`,
          body: { email, variables: variableUpdates },
        });

        if (variableResult.result) {
          results.push({ type: 'variables', success: true, count: variableUpdates.length });
          hasUpdates = true;
        } else {
          results.push({ type: 'variables', success: false, error: 'API returned failure' });
        }
      } catch (error: unknown) {
        results.push({ type: 'variables', success: false, error: messageOf(error) });
      }
    }

    if (!hasUpdates && !phone && (!variables || Object.keys(variables).length === 0)) {
      throw new Error('No updates provided. Please specify phone number or variables to update.');
    }

    const successfulUpdates = results.filter(r => r.success);
    const failedUpdates = results.filter(r => !r.success);

    if (successfulUpdates.length === 0) {
      throw new Error(`All updates failed: ${failedUpdates.map(f => f.error).join(', ')}`);
    }

    return {
      success: true,
      message: `Subscriber ${email} updated successfully`,
      email,
      updates: results,
      hasFailures: failedUpdates.length > 0,
    };
  },
});

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type UpdateResult = {
  type: 'phone' | 'variables';
  success: boolean;
  value?: string;
  count?: number;
  error?: string;
};
