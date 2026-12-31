import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, emptyToNull, makeClient } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_service',
  classification: 'WRITE',
  displayName: 'Update Service',
  description: 'Updates a service in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.service,
  aiMetadata: { description: 'Update an existing Clockodo service identified by its numeric service ID, changing only the fields you supply (name, number, active flag, note). Idempotent: re-sending the same values leaves the service unchanged. Requires a service ID; use Create Service to add a new one.', idempotent: true },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Service to update',
      icon: 'tag',
      props: ['service_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['update_info', 'name', 'number', 'active_status', 'note'],
    },
  ],
  props: {
    update_info: clockodoCommon.updateInfo(),
    service_id: clockodoCommon.service_id(true, null),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Consulting',
      required: false,
      width: 'half',
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. S-10',
      required: false,
      width: 'half',
    }),
    active: clockodoCommon.legacyCheckbox({
      displayName: 'Active',
      statusName: 'Active Status',
    }),
    active_status: clockodoCommon.keepYesNo({
      displayName: 'Active Status',
      description: 'No hides it from time tracking.',
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.service_id, field: 'Service' });
    return makeClient(auth.props).updateService({
      id,
      request: clockodoRequests.compact({
        name: propsValue.name || undefined,
        number: emptyToNull(propsValue.number),
        active: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.active, status: propsValue.active_status, field: 'Active Status' }),
        note: emptyToNull(propsValue.note),
      }),
    });
  },
});
