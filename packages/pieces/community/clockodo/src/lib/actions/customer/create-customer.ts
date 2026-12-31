import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, emptyToNull, makeClient, normalizeColor } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'create_customer',
  classification: 'WRITE',
  displayName: 'Create Customer',
  description: 'Creates a customer in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.customer,
  aiMetadata: { description: 'Create a new Clockodo customer with a name and optional number, active flag, billable default, note, and color. Not idempotent: each call adds another customer even with identical input, so guard against duplicates. To edit an existing customer use Update Customer.', idempotent: false },
  propertyGroups: [
    {
      key: 'customer',
      display: 'section',
      label: 'Customer',
      icon: 'user',
      props: ['name', 'number', 'color', 'note'],
    },
    {
      key: 'settings',
      display: 'section',
      label: 'Settings',
      icon: 'sliders',
      props: ['active', 'billable'],
    },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Acme GmbH',
      required: true,
      width: 'half',
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. C-1001',
      required: false,
      width: 'half',
    }),
    active: Property.Checkbox({
      displayName: 'Active',
      description: 'Inactive ones are hidden from time tracking.',
      required: false,
      defaultValue: true,
    }),
    billable: Property.Checkbox({
      displayName: 'Billable',
      description: 'Ticked: new entries are billable by default. Unticked: Clockodo decides.',
      required: false,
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
    const client = makeClient(auth.props);
    return client.createCustomer(
      clockodoRequests.customerBody({
        name: propsValue.name,
        number: emptyToNull(propsValue.number),
        active: propsValue.active ?? undefined,
        billable_default: propsValue.billable ? true : undefined,
        note: emptyToNull(propsValue.note),
        color: normalizeColor(propsValue.color),
      })
    );
  },
});
