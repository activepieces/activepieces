import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

export const listFormsAction = createAction({
  auth: emailitAuth,
  name: 'list_forms',
  displayName: 'List Forms',
  description: 'List signup and lead-capture forms in your Emailit workspace.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of Emailit signup and lead-capture forms via GET /v2/forms, optionally filtered by name search. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.formList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'limit', 'page'] },
  ],
  props: {
    search: Property.ShortText({ displayName: 'Search', description: 'Filter forms by name.', required: false }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/forms',
      query: { search: emailitValues.optionalText(propsValue.search), limit, page },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});

export const getFormAction = createAction({
  auth: emailitAuth,
  name: 'get_form',
  displayName: 'Get Form',
  description: 'Fetch details and configuration for a single Emailit form by ID.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Retrieves one Emailit form by form ID (frm_...) via GET /v2/forms/{id}, returning its name, type, status, and timestamps. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.form,
  propertyGroups: [
    { key: 'form', display: 'section', label: 'Form', icon: 'file', props: ['form_id'] },
  ],
  props: {
    form_id: Property.ShortText({ displayName: 'Form ID', placeholder: 'frm_2xFh3Ka9LmP2nR6t', required: true }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.form_id, label: 'Form ID' });
    return emailitClient.request({ auth, method: HttpMethod.GET, path: `/forms/${segment}` });
  },
});

export const listSegmentsAction = createAction({
  auth: emailitAuth,
  name: 'list_segments',
  displayName: 'List Segments',
  description: 'List dynamic contact segments in your Emailit workspace.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of dynamic contact segments in your Emailit workspace via GET /v2/segments, with optional search and contact counts. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.segmentList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['search', 'with_counts', 'limit', 'page'] },
  ],
  props: {
    search: Property.ShortText({ displayName: 'Search', description: 'Filter segments by name.', required: false }),
    with_counts: Property.Checkbox({
      displayName: 'Include Contact Counts',
      required: false,
      defaultValue: true,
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
      path: '/segments',
      query: {
        search: emailitValues.optionalText(propsValue.search),
        with_counts: propsValue.with_counts === false ? false : true,
        limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});

export const listSegmentContactsAction = createAction({
  auth: emailitAuth,
  name: 'list_segment_contacts',
  displayName: 'List Segment Contacts',
  description: 'List contacts currently matching a dynamic Emailit segment.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of contacts currently matching a dynamic Emailit segment via GET /v2/segments/{id}/contacts. Useful for syncing dynamic segments to external CRMs or ad audiences. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.contactList,
  propertyGroups: [
    { key: 'segment', display: 'section', label: 'Segment & Filters', icon: 'users', props: ['segment_id', 'search', 'limit', 'page'] },
  ],
  props: {
    segment_id: Property.ShortText({ displayName: 'Segment ID', placeholder: 'seg_2xFh3Ka9LmP2nR6t', required: true }),
    search: Property.ShortText({ displayName: 'Search', description: 'Filter contacts by email or name.', required: false }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.segment_id, label: 'Segment ID' });
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/segments/${segment}/contacts`,
      query: { search: emailitValues.optionalText(propsValue.search), limit, page },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});
