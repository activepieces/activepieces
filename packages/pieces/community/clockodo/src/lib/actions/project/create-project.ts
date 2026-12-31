import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, emptyToNull, makeClient } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'create_project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Creates a project in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.project,
  aiMetadata: { description: 'Create a new Clockodo project under a customer, with optional number, budget, billing defaults, and note. Not idempotent: each call adds another project even with identical input, so guard against duplicates. To change an existing project use Update Project.', idempotent: false },
  propertyGroups: [
    {
      key: 'project',
      display: 'section',
      label: 'Project',
      icon: 'file',
      props: ['name', 'number', 'customer_id', 'note'],
    },
    {
      key: 'budget',
      display: 'section',
      label: 'Budget',
      icon: 'tag',
      props: ['budget', 'budget_is_hours', 'budget_is_not_strict'],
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
      placeholder: 'e.g. Website',
      required: true,
      width: 'half',
    }),
    customer_id: clockodoCommon.customer_id(),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. P-2026-01',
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
    budget: Property.Number({
      displayName: 'Budget',
      description: 'An amount of money, or hours if Budget in Hours is ticked.',
      required: false,
    }),
    budget_is_hours: Property.Checkbox({
      displayName: 'Budget in Hours',
      description: 'Tick if the budget counts hours. Needs a Budget.',
      required: false,
    }),
    budget_is_not_strict: Property.Checkbox({
      displayName: 'Soft Budget',
      description: 'Tick if the budget may be exceeded. Needs a Budget.',
      required: false,
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const customers_id = clockodoRequests.parseId({ value: propsValue.customer_id, field: 'Customer' });
    return makeClient(auth.props).createProject(
      clockodoRequests.projectCreateBody({
        name: propsValue.name,
        customers_id,
        number: emptyToNull(propsValue.number),
        active: propsValue.active ?? undefined,
        billable_default: propsValue.billable ? true : undefined,
        note: emptyToNull(propsValue.note),
        budget_input: {
          amount: propsValue.budget,
          is_hours: propsValue.budget_is_hours || undefined,
          is_not_strict: propsValue.budget_is_not_strict || undefined,
        },
      })
    );
  },
});
