import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, makeClient, reformatDateTime } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_entry',
  classification: 'WRITE',
  displayName: 'Update Entry',
  description: 'Updates an entry in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.entry,
  aiMetadata: {
    description:
      'Modifies an existing Clockodo time-record entry identified by entry_id, changing any of its customer, project, service, user, time window, or description. A new customer or project also resets billable to its default, unless the entry is billed. Use to correct or amend an already-logged entry rather than creating a new one (use Create Entry for new records). Idempotent: applying the same field values to the same entry_id converges to the same state.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Entry to update',
      icon: 'calendar',
      props: ['entry_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['update_info', 'customer_id', 'project_id', 'service_id', 'text', 'time_since', 'time_until', 'user_id'],
    },
  ],
  props: {
    update_info: Property.MarkDown({
      value: 'Empty fields keep their current value. A new Customer or Project also resets billable to its default, unless the entry is billed.',
      variant: MarkdownVariant.INFO,
    }),
    entry_id: Property.Number({
      displayName: 'Entry ID',
      description: 'Numeric ID of the time entry (from Get Entries).',
      required: true,
    }),
    customer_id: clockodoCommon.customer_id(false),
    project_id: clockodoCommon.project_id(false),
    service_id: clockodoCommon.service_id(false),
    time_since: Property.DateTime({
      width: 'half',
      displayName: 'Start Time',
      required: false,
    }),
    time_until: Property.DateTime({
      width: 'half',
      displayName: 'End Time',
      description: 'Must be after Start Time.',
      required: false,
    }),
    text: Property.LongText({
      displayName: 'Description',
      description: 'New description of the work.',
      placeholder: 'e.g. Sprint planning',
      required: false,
    }),
    user_id: clockodoCommon.user_id(false),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.entry_id, field: 'Entry ID' });
    const client = makeClient(auth.props);
    const request = clockodoRequests.entryUpdateFields({
      customers_id: clockodoRequests.parseOptionalId({ value: propsValue.customer_id, field: 'Customer' }),
      projects_id: clockodoRequests.parseOptionalId({ value: propsValue.project_id, field: 'Project' }),
      services_id: clockodoRequests.parseOptionalId({ value: propsValue.service_id, field: 'Service' }),
      users_id: clockodoRequests.parseOptionalId({ value: propsValue.user_id, field: 'User' }),
      text: propsValue.text ?? undefined,
      time_since: reformatDateTime(propsValue.time_since),
      time_until: reformatDateTime(propsValue.time_until),
    });
    if (Object.keys(request).length === 0) {
      throw new Error(
        'Nothing to update: every field is empty. Set at least one field; a mapped value that resolved to empty, or a date the engine could not read (use ISO 8601, for example 2026-03-31T09:00:00Z), counts as empty.'
      );
    }
    return client.updateEntry({ id, request });
  },
});
