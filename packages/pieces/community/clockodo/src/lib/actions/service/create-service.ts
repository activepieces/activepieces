import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { emptyToNull, makeClient } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'create_service',
  classification: 'WRITE',
  displayName: 'Create Service',
  description: 'Creates a service in Clockodo',
  audience: 'both',
  outputSchema: clockodoOutputSchemas.service,
  aiMetadata: { description: 'Create a new Clockodo service (a billable activity type) with a name and optional number, active flag, and note. Not idempotent: each call adds another service even with identical input, so guard against duplicates. To edit an existing service use Update Service.', idempotent: false },
  propertyGroups: [
    {
      key: 'service',
      display: 'section',
      label: 'Service',
      icon: 'tag',
      props: ['name', 'number', 'note', 'active'],
    },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Consulting',
      required: true,
      width: 'half',
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. S-10',
      required: false,
      width: 'half',
    }),
    active: Property.Checkbox({
      displayName: 'Active',
      description: 'Inactive ones are hidden from time tracking.',
      required: false,
      defaultValue: true,
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return makeClient(auth.props).createService({
      name: propsValue.name,
      number: emptyToNull(propsValue.number),
      active: propsValue.active ?? undefined,
      note: emptyToNull(propsValue.note),
    });
  },
});
