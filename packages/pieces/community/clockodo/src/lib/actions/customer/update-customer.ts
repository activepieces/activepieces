import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, emptyToNull, makeClient, normalizeColor } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_customer',
  classification: 'WRITE',
  displayName: 'Update Customer',
  description: 'Updates a customer in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.customer,
  aiMetadata: { description: 'Update an existing Clockodo customer identified by their numeric customer ID, changing only the fields you supply (name, number, active flag, billable default, note, color). Idempotent: re-sending the same values leaves the customer unchanged. Requires a customer ID; use Create Customer to add a new one.', idempotent: true },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Customer to update',
      icon: 'user',
      props: ['customer_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['update_info', 'name', 'number', 'color', 'active_status', 'billable_status', 'note'],
    },
  ],
  props: {
    update_info: clockodoCommon.updateInfo(),
    customer_id: clockodoCommon.customer_id(true, null),
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Acme GmbH',
      required: false,
      width: 'half',
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. C-1001',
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
      width: 'half',
    }),
    billable: clockodoCommon.legacyCheckbox({
      displayName: 'Billable',
      statusName: 'Billable Status',
    }),
    billable_status: clockodoCommon.keepYesNo({
      displayName: 'Billable Status',
      description: 'Whether new entries are billable by default.',
      width: 'half',
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
    color: clockodoCommon.color(false),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.customer_id, field: 'Customer' });
    return makeClient(auth.props).updateCustomer({
      id,
      request: clockodoRequests.customerBody({
        name: propsValue.name || undefined,
        number: emptyToNull(propsValue.number),
        active: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.active, status: propsValue.active_status, field: 'Active Status' }),
        billable_default: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.billable, status: propsValue.billable_status, field: 'Billable Status' }),
        note: emptyToNull(propsValue.note),
        color: normalizeColor(propsValue.color),
      }),
    });
  },
});
