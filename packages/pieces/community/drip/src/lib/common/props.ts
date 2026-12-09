import { Property } from '@activepieces/pieces-framework';

export const dripProps = {
  accountId: ({ advanced = true }: { advanced?: boolean } = {}) =>
    Property.ShortText({
      displayName: 'Account ID',
      description: 'Only needed when your token has several accounts. See List Accounts.',
      placeholder: '9999999',
      required: false,
      advanced,
    }),
  subscriber: ({ description }: { description?: string } = {}) =>
    Property.ShortText({
      displayName: 'Subscriber Email or ID',
      description: description ?? 'The subscriber email address or Drip subscriber ID.',
      placeholder: 'jane@example.com',
      required: true,
    }),
  email: ({ required = true, description }: { required?: boolean; description?: string } = {}) =>
    Property.ShortText({
      displayName: 'Email',
      description: description ?? 'The subscriber email address.',
      required,
    }),
  page: () =>
    Property.Number({
      displayName: 'Page',
      description: 'Starts at 1. Raise it while Has More is true.',
      required: false,
      defaultValue: 1,
      width: 'half',
    }),
  perPage: ({ max }: { max: number }) =>
    Property.Number({
      displayName: 'Results per Page',
      description: `Up to ${max}.`,
      required: false,
      defaultValue: 100,
      width: 'half',
    }),
  tags: ({ displayName = 'Tags', description }: { displayName?: string; description?: string } = {}) =>
    Property.Array({
      displayName,
      description: description ?? 'Tags to apply to the subscriber.',
      required: false,
    }),
  customFields: () =>
    Property.Object({
      displayName: 'Custom Fields',
      description: 'Custom field values keyed by field identifier, e.g. {"shirt_size": "Medium"}. A new identifier creates the custom field in Drip.',
      required: false,
    }),
  timeZone: () =>
    Property.ShortText({
      displayName: 'Time Zone',
      description: 'The subscriber time zone in Olson format, e.g. America/Los_Angeles.',
      required: false,
    }),
};

export const pagingDefaults = {
  perPage: 100,
  maxPerPage: 1000,
  maxPerPageSmall: 100,
};
