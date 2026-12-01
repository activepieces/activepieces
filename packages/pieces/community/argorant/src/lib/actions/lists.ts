import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { argorantAuth } from '../auth';
import { argorantRequest } from '../common/client';
import { argorantProps } from '../common/props';

export const createListAction = createAction({
  auth: argorantAuth,
  name: 'create_list',
  displayName: 'Create List',
  description: 'Create a saved list, optionally filled with people from record IDs or search filters.',
  props: {
    name: Property.ShortText({ displayName: 'List Name', required: true }),
    record_ids: Property.Array({ displayName: 'Record IDs', description: 'Optional record_id values from Find Contacts.', required: false }),
    ...argorantProps.searchFilterProps,
  },
  async run(context) {
    const { name, record_ids, ...filters } = context.propsValue;
    const ids = (record_ids ?? []).map((v) => String(v)).filter((v) => v.length > 0);
    const f = argorantProps.toSearchFilters(filters);
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/lists',
      body: {
        name,
        ...(ids.length > 0 ? { record_ids: ids } : {}),
        ...(Object.keys(f).length > 0 ? { filters: f } : {}),
      },
    });
  },
});

export const addPeopleToListAction = createAction({
  auth: argorantAuth,
  name: 'add_people_to_list',
  displayName: 'Add People to List',
  description: 'Add people to a saved list by record IDs.',
  props: {
    list_id: argorantProps.listDropdown({ description: 'The list to add people to.' }),
    record_ids: Property.Array({ displayName: 'Record IDs', required: true }),
  },
  async run(context) {
    const ids = (context.propsValue.record_ids ?? []).map((v) => String(v)).filter((v) => v.length > 0);
    if (ids.length === 0) {
      throw new Error('Give at least one record ID.');
    }
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/lists/${encodeURIComponent(String(context.propsValue.list_id))}/items`,
      body: { record_ids: ids },
    });
  },
});

export const exportListAction = createAction({
  auth: argorantAuth,
  name: 'export_list',
  displayName: 'Export List',
  description: 'Start an export of a saved list with checked emails. Use the "Export Ready" trigger or "Get Export" to collect the file.',
  props: {
    list_id: argorantProps.listDropdown({ description: 'The list to export.' }),
    limit: Property.Number({ displayName: 'Max Rows', required: false }),
    exclude_previously_exported: Property.Checkbox({
      displayName: 'Skip Already Exported People',
      required: false,
      defaultValue: true,
    }),
    include_phones: Property.Checkbox({ displayName: 'Include Phone Numbers', required: false, defaultValue: false }),
  },
  async run(context) {
    const p = context.propsValue;
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/lists/${encodeURIComponent(String(p.list_id))}/export`,
      body: {
        ...(p.limit ? { limit: p.limit } : {}),
        exclude_previously_exported: p.exclude_previously_exported ?? true,
        include_phones: p.include_phones ?? false,
      },
    });
  },
});

export const getExportAction = createAction({
  auth: argorantAuth,
  name: 'get_export',
  displayName: 'Get Export',
  description: 'Get the status and download link of an export.',
  props: {
    job_id: Property.ShortText({ displayName: 'Export Job ID', required: true }),
  },
  async run(context) {
    return argorantRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: `/exports/${encodeURIComponent(context.propsValue.job_id)}`,
    });
  },
});
