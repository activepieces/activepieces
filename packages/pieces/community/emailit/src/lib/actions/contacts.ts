import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

function parseTagList(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  const tags = raw
    .flatMap((item) => (typeof item === 'string' ? item.split(',') : []))
    .map((item) => item.trim())
    .filter((item) => item !== '');
  if (tags.length === 0) {
    throw new Error('At least one tag is required.');
  }
  if (tags.length > 50) {
    throw new Error(`At most 50 tags can be updated at once (got ${tags.length}).`);
  }
  return Array.from(new Set(tags));
}

function unwrapData(body: unknown): unknown {
  return emailitClient.isRecord(body) && emailitClient.isRecord(body['data']) ? body['data'] : body;
}

export const listContactsAction = createAction({
  auth: emailitAuth,
  name: 'list_contacts',
  displayName: 'List Contacts',
  description: 'Search and list workspace contacts with optional audience, tag, and subscription filters.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of contacts in your Emailit workspace via GET /v2/contacts, optionally filtered by search text, audience ID, tag, or unsubscribed status. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.contactList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'audience_id', 'tag', 'unsubscribed', 'limit', 'page'] },
  ],
  props: {
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Filter contacts by email or name.',
      required: false,
    }),
    audience_id: Property.ShortText({
      displayName: 'Audience ID',
      description: 'Optional audience ID (aud_...) to filter contacts by membership.',
      required: false,
    }),
    tag: Property.ShortText({
      displayName: 'Tag',
      description: 'Optional tag name to filter contacts.',
      required: false,
    }),
    unsubscribed: Property.StaticDropdown<'any' | 'yes' | 'no'>({
      displayName: 'Global Unsubscribed',
      required: false,
      defaultValue: 'any',
      options: {
        disabled: false,
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Unsubscribed only', value: 'yes' },
          { label: 'Subscribed only', value: 'no' },
        ],
      },
    }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/contacts',
      query: {
        search: emailitValues.optionalText(propsValue.search),
        audience_id: emailitValues.optionalText(propsValue.audience_id),
        'filter[tag]': emailitValues.optionalText(propsValue.tag),
        unsubscribed: propsValue.unsubscribed === 'yes' ? true : propsValue.unsubscribed === 'no' ? false : undefined,
        limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});

export const deleteContactAction = createAction({
  auth: emailitAuth,
  name: 'delete_contact',
  displayName: 'Delete Contact',
  description: 'Permanently delete a contact from your Emailit workspace by ID or email address.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Permanently deletes a contact from Emailit via DELETE /v2/contacts/{id}, identified by contact ID (con_...) or email address. If the contact does not exist, returns alreadyRemoved: true so retries stay idempotent. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.removed,
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['contact'] },
  ],
  props: {
    contact: Property.ShortText({
      displayName: 'Contact ID or Email',
      description: 'The contact ID (con_...) or email address to delete.',
      placeholder: 'ada@example.com',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const raw = emailitValues.requiredText({ value: propsValue.contact, label: 'Contact ID or Email' });
    const segment = emailitClient.seg({ value: raw, label: 'Contact ID or Email' });
    try {
      const body = await emailitClient.request({
        auth,
        method: HttpMethod.DELETE,
        path: `/contacts/${segment}`,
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

export const addContactTagsAction = createAction({
  auth: emailitAuth,
  name: 'add_contact_tags',
  displayName: 'Add Contact Tags',
  description: 'Add one or more tags to an Emailit contact (can trigger tag-based automations).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Adds up to 50 lowercase tags to an Emailit contact (by contact ID or email) via POST /v2/contacts/{id}/tags. Emits contact.updated so Emailit "Tag added" automations can fire. Idempotent for tags already present. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.contactTags,
  propertyGroups: [
    { key: 'tags', display: 'section', label: 'Contact & Tags', icon: 'user', props: ['contact', 'tags'] },
  ],
  props: {
    contact: Property.ShortText({
      displayName: 'Contact ID or Email',
      description: 'The contact ID (con_...) or email address.',
      placeholder: 'ada@example.com',
      required: true,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'One or more tags to add (up to 50, max 64 characters each).',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.contact, label: 'Contact ID or Email' });
    const tags = parseTagList(propsValue.tags);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/contacts/${segment}/tags`,
      body: { tags },
      redactBody: true,
    });
    return unwrapData(body);
  },
});

export const removeContactTagsAction = createAction({
  auth: emailitAuth,
  name: 'remove_contact_tags',
  displayName: 'Remove Contact Tags',
  description: 'Remove one or more tags from an Emailit contact.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Removes up to 50 tags from an Emailit contact (by contact ID or email) via DELETE /v2/contacts/{id}/tags. Emits contact.updated so Emailit "Tag removed" automations can fire. Idempotent for tags already absent. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.contactTags,
  propertyGroups: [
    { key: 'tags', display: 'section', label: 'Contact & Tags', icon: 'user', props: ['contact', 'tags'] },
  ],
  props: {
    contact: Property.ShortText({
      displayName: 'Contact ID or Email',
      description: 'The contact ID (con_...) or email address.',
      placeholder: 'ada@example.com',
      required: true,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'One or more tags to remove (up to 50).',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.contact, label: 'Contact ID or Email' });
    const tags = parseTagList(propsValue.tags);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.DELETE,
      path: `/contacts/${segment}/tags`,
      body: { tags },
      redactBody: true,
    });
    return unwrapData(body);
  },
});

export const updateContactScoreAction = createAction({
  auth: emailitAuth,
  name: 'update_contact_score',
  displayName: 'Update Contact Lead Score',
  description: 'Add to, subtract from, or set a contact\'s lead score in Emailit.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Updates a contact\'s integer lead score via POST /v2/contacts/{id}/score by adding, subtracting, or setting an exact value. Emits contact.updated so "Score changed" automations can fire. Not idempotent for add/subtract operations. Needs a Full Access key.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.contactScore,
  propertyGroups: [
    { key: 'score', display: 'section', label: 'Lead Score', icon: 'sliders', props: ['contact', 'operation', 'value'] },
  ],
  props: {
    contact: Property.ShortText({
      displayName: 'Contact ID or Email',
      description: 'The contact ID (con_...) or email address.',
      placeholder: 'ada@example.com',
      required: true,
    }),
    operation: Property.StaticDropdown<'add' | 'subtract' | 'set', true>({
      displayName: 'Operation',
      required: true,
      defaultValue: 'add',
      options: {
        disabled: false,
        options: [
          { label: 'Add', value: 'add' },
          { label: 'Subtract', value: 'subtract' },
          { label: 'Set exact score', value: 'set' },
        ],
      },
    }),
    value: Property.Number({
      displayName: 'Score Value',
      description: 'Whole number to add, subtract, or set.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.contact, label: 'Contact ID or Email' });
    const score = Number(propsValue.value);
    if (!Number.isInteger(score)) {
      throw new Error('Score Value must be a whole number.');
    }
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/contacts/${segment}/score`,
      body: { operation: propsValue.operation, value: score },
    });
    return unwrapData(body);
  },
});
