import { mailchimpOutputSchemas } from '../common/output-schemas';
import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { mailchimpApi, MailchimpApiError } from '../common/client';
import { mailchimpCommon } from '../common';
import { mailchimpAuth } from '../..';

export const unsubscribeEmail = createAction({
  auth: mailchimpAuth,
  name: 'unsubscribe_email',
  classification: 'DESTRUCTIVE',
  displayName: 'Unsubscribe Email',
  description: 'Unsubscribe an email address from an audience',
  audience: 'human',
  aiMetadata: { description: 'Sets an email address to unsubscribed in one audience (list) through a batch upsert. An existing member is updated to unsubscribed (unless Update Existing is off, then it is left unchanged); an address not yet in the audience is added as unsubscribed. Fails if Mailchimp rejects the address. Use to opt a contact out of a specific audience. Idempotent: repeating converges to the same unsubscribed state.', idempotent: true },
  outputSchema: mailchimpOutputSchemas['unsubscribeEmail'],
  propertyGroups: [
    {
      key: 'subscriber',
      display: 'section',
      label: 'Subscriber',
      icon: 'user',
      props: ['list_id', 'email_address'],
    },
    {
      key: 'options',
      display: 'section',
      label: 'Options',
      icon: 'sliders',
      props: ['update_existing'],
    },
  ],
  props: {
    list_id: mailchimpCommon.mailChimpListIdDropdown,
    email_address: Property.ShortText({
      displayName: 'Email Address',
      description: 'The address to unsubscribe.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    update_existing: Property.Checkbox({
      displayName: 'Update Existing',
      description: 'Unsubscribe the address when it is already in the audience. When off, existing members are left unchanged.',
      required: false,
      defaultValue: true,
    }),
    skip_merge_validation: Property.Checkbox({
      displayName: 'Skip Merge Validation',
      description: 'Save the subscriber even if required merge fields are empty.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    skip_duplicate_check: Property.Checkbox({
      displayName: 'Skip Duplicate Check',
      description: "Skip Mailchimp's duplicate-address check.",
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run(context) {
    const listId = mailchimpApi.requireText({ value: context.propsValue.list_id, label: 'Audience' });
    const email = mailchimpApi.requireText({ value: context.propsValue.email_address, label: 'Email Address' });
    const client = mailchimpApi.createClient({ accessToken: context.auth.access_token });
    const updateExisting = context.propsValue.update_existing === true;
    const result = await client.request<BatchResult>({
      method: HttpMethod.POST,
      path: `/lists/${encodeURIComponent(listId)}`,
      queryParams: {
        skip_merge_validation: context.propsValue.skip_merge_validation ? true : undefined,
        skip_duplicate_check: context.propsValue.skip_duplicate_check ? true : undefined,
      },
      body: {
        members: [{ email_address: email, status: 'unsubscribed' }],
        update_existing: context.propsValue.update_existing,
      },
      operation: 'unsubscribe email',
    });
    const allErrors = result.errors ?? [];
    const blocking = updateExisting ? allErrors : allErrors.filter((item) => item.error_code !== 'ERROR_CONTACT_EXISTS');
    if (blocking.length > 0) {
      const detail = blocking
        .map((item) => [item.email_address, item.error_code, item.error].filter((part) => typeof part === 'string' && part.length > 0).join(': '))
        .join('; ');
      throw new MailchimpApiError({
        message: `Mailchimp did not unsubscribe ${email}: ${detail}`,
        status: 400,
        responseBody: { errors: blocking },
      });
    }
    return {
      success: true,
      message: allErrors.length > blocking.length
        ? `Email ${email} is already in the audience and was left unchanged (Update Existing is off)`
        : `Email ${email} has been unsubscribed`,
      new_members: result.new_members ?? [],
      updated_members: result.updated_members ?? [],
      errors: allErrors,
      total_created: result.total_created ?? 0,
      total_updated: result.total_updated ?? 0,
      error_count: result.error_count ?? 0,
      _links: result._links ?? [],
    };
  },
});

type BatchResult = {
  new_members?: { id: string; email_address: string; status: string }[];
  updated_members?: { id: string; email_address: string; status: string }[];
  errors?: { email_address?: string; error?: string; error_code?: string }[];
  total_created?: number;
  total_updated?: number;
  error_count?: number;
  _links?: unknown[];
};
