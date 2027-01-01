import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { EmailitApiError, emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

export const createAudienceAction = createAction({
  auth: emailitAuth,
  name: 'create_audience',
  displayName: 'Create Audience',
  description: 'Create a new subscriber audience in Emailit (returns existing audience if name already exists).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a subscriber audience in Emailit via POST /v2/audiences with optional visibility and double opt-in settings. If an audience with the same name already exists (409), returns that existing audience with alreadyExists: true. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.audience,
  propertyGroups: [
    { key: 'audience', display: 'section', label: 'Audience', icon: 'users', props: ['name', 'visibility', 'public_name', 'public_description', 'double_opt_in'] },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Audience Name',
      placeholder: 'Product Updates',
      required: true,
    }),
    visibility: Property.StaticDropdown<'public' | 'private'>({
      displayName: 'Visibility',
      description: 'Controls whether subscribers see this audience in preference centers.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Private', value: 'private' },
          { label: 'Public', value: 'public' },
        ],
      },
    }),
    public_name: Property.ShortText({
      displayName: 'Public Name',
      description: 'Optional subscriber-facing display name.',
      required: false,
    }),
    public_description: Property.LongText({
      displayName: 'Public Description',
      description: 'Optional subscriber-facing description.',
      required: false,
    }),
    double_opt_in: Property.Checkbox({
      displayName: 'Double Opt-In',
      description: 'Require email confirmation before new subscribers become active.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const payload = emailitValues.compact({
      name: emailitValues.requiredText({ value: propsValue.name, label: 'Audience Name' }),
      visibility: propsValue.visibility,
      public_name: emailitValues.optionalText(propsValue.public_name),
      public_description: emailitValues.optionalText(propsValue.public_description),
      double_opt_in: typeof propsValue.double_opt_in === 'boolean' ? propsValue.double_opt_in : undefined,
    });
    try {
      const body = await emailitClient.request({
        auth,
        method: HttpMethod.POST,
        path: '/audiences',
        body: payload,
      });
      return emailitClient.isRecord(body) ? { ...body, alreadyExists: false } : body;
    } catch (error) {
      if (error instanceof EmailitApiError && error.status === 409 && emailitClient.isRecord(error.responseBody)) {
        const existing = error.responseBody['existing'];
        if (emailitClient.isRecord(existing)) {
          return { ...existing, alreadyExists: true };
        }
      }
      throw error;
    }
  },
});

export const updateAudienceAction = createAction({
  auth: emailitAuth,
  name: 'update_audience',
  displayName: 'Update Audience',
  description: 'Update an Emailit audience\'s name, visibility, or double opt-in settings.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates an existing Emailit audience via POST /v2/audiences/{id}. Only fields you provide are modified; requires at least one field to change. Safe to retry with the same values. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.audience,
  propertyGroups: [
    { key: 'audience', display: 'section', label: 'Audience', icon: 'users', props: ['audience', 'name', 'visibility', 'public_name', 'public_description', 'double_opt_in'] },
  ],
  props: {
    audience: emailitProps.audienceId(),
    name: Property.ShortText({ displayName: 'New Name', required: false }),
    visibility: Property.StaticDropdown<'keep' | 'public' | 'private'>({
      displayName: 'Visibility',
      required: false,
      defaultValue: 'keep',
      options: {
        disabled: false,
        options: [
          { label: 'Keep unchanged', value: 'keep' },
          { label: 'Private', value: 'private' },
          { label: 'Public', value: 'public' },
        ],
      },
    }),
    public_name: Property.ShortText({ displayName: 'Public Name', required: false }),
    public_description: Property.LongText({ displayName: 'Public Description', required: false }),
    double_opt_in: Property.StaticDropdown<'keep' | 'on' | 'off'>({
      displayName: 'Double Opt-In',
      required: false,
      defaultValue: 'keep',
      options: {
        disabled: false,
        options: [
          { label: 'Keep unchanged', value: 'keep' },
          { label: 'Enabled', value: 'on' },
          { label: 'Disabled', value: 'off' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.audience, label: 'Audience' });
    const body = emailitValues.compact({
      name: emailitValues.optionalText(propsValue.name),
      visibility: propsValue.visibility && propsValue.visibility !== 'keep' ? propsValue.visibility : undefined,
      public_name: emailitValues.optionalText(propsValue.public_name),
      public_description: emailitValues.optionalText(propsValue.public_description),
      double_opt_in: emailitValues.tracking(propsValue.double_opt_in),
    });
    if (Object.keys(body).length === 0) {
      throw new Error('Provide at least one field to update on the audience.');
    }
    return emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/audiences/${segment}`,
      body,
    });
  },
});

export const deleteAudienceAction = createAction({
  auth: emailitAuth,
  name: 'delete_audience',
  displayName: 'Delete Audience',
  description: 'Delete an Emailit audience by ID or name.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Deletes an Emailit audience via DELETE /v2/audiences/{id}. Returns alreadyRemoved: true if the audience was already deleted so retries stay idempotent. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.removed,
  propertyGroups: [
    { key: 'audience', display: 'section', label: 'Audience', icon: 'users', props: ['audience'] },
  ],
  props: {
    audience: emailitProps.audienceId(),
  },
  async run({ auth, propsValue }) {
    const raw = emailitValues.requiredText({ value: propsValue.audience, label: 'Audience' });
    const segment = emailitClient.seg({ value: raw, label: 'Audience' });
    try {
      const body = await emailitClient.request({
        auth,
        method: HttpMethod.DELETE,
        path: `/audiences/${segment}`,
      });
      return emailitClient.isRecord(body)
        ? { ...body, deleted: true, alreadyRemoved: false }
        : { id: raw, deleted: true, alreadyRemoved: false };
    } catch (error) {
      if (emailitClient.statusOf(error) === 404) {
        return { id: raw, deleted: false, alreadyRemoved: true };
      }
      throw error;
    }
  },
});

export const listSubscribersAction = createAction({
  auth: emailitAuth,
  name: 'list_subscribers',
  displayName: 'List Audience Subscribers',
  description: 'List subscribers belonging to a specific Emailit audience.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of subscribers in a given Emailit audience via GET /v2/audiences/{id}/subscribers, optionally filtered by search text or subscription status. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.subscriberList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Audience & Filters', icon: 'filter', props: ['audience', 'search', 'subscribed', 'limit', 'page'] },
  ],
  props: {
    audience: emailitProps.audienceId(),
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Filter subscribers by email or name.',
      required: false,
    }),
    subscribed: Property.StaticDropdown<'any' | 'yes' | 'no'>({
      displayName: 'Subscription Status',
      required: false,
      defaultValue: 'any',
      options: {
        disabled: false,
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Subscribed only', value: 'yes' },
          { label: 'Unsubscribed only', value: 'no' },
        ],
      },
    }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.audience, label: 'Audience' });
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/audiences/${segment}/subscribers`,
      query: {
        search: emailitValues.optionalText(propsValue.search),
        subscribed: propsValue.subscribed === 'yes' ? true : propsValue.subscribed === 'no' ? false : undefined,
        limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});
