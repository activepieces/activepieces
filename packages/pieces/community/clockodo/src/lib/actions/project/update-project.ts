import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, emptyToNull, makeClient } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_project',
  classification: 'WRITE',
  displayName: 'Update Project',
  description: 'Updates a project in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.project,
  aiMetadata: { description: 'Update an existing Clockodo project identified by its numeric project ID, changing only the fields you supply (name, customer, budget, billing default, completed, note); marking completed needs at least one billable entry; billing complete marks all entries of the project as billed or not billed; billed amount is not used. Idempotent: re-sending the same values leaves the project unchanged. Requires a project ID; use Create Project to add a new one.', idempotent: true },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Project to update',
      icon: 'file',
      props: ['project_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['update_info', 'customer_id', 'name', 'number', 'active_status', 'billable_status', 'note'],
    },
    {
      key: 'budget',
      display: 'section',
      label: 'Budget',
      icon: 'tag',
      props: ['budget', 'budget_is_hours_status', 'budget_is_not_strict_status'],
    },
    {
      key: 'progress',
      display: 'section',
      label: 'Progress',
      icon: 'calendar',
      props: ['completed_status', 'billing_complete_status'],
    },
  ],
  props: {
    update_info: clockodoCommon.updateInfo(),
    project_id: clockodoCommon.project_id(true, false, null),
    customer_id: {
      ...clockodoCommon.customer_id(false),
      description: 'Moves the project to this customer.',
    },
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'e.g. Website relaunch',
      required: false,
      width: 'half',
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Your own reference number.',
      placeholder: 'e.g. P-2026-01',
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
    budget: Property.Number({
      displayName: 'Budget',
      description: 'Keeps the current budget type unless you change it below.',
      required: false,
    }),
    budget_is_hours: clockodoCommon.legacyCheckbox({
      displayName: 'Budget in Hours',
      statusName: 'Budget in Hours Status',
    }),
    budget_is_not_strict: clockodoCommon.legacyCheckbox({
      displayName: 'Soft Budget',
      statusName: 'Soft Budget Status',
    }),
    budget_is_hours_status: clockodoCommon.keepYesNo({
      displayName: 'Budget in Hours Status',
      description: 'Yes: hours. No: money. Needs a Budget.',
      width: 'half',
    }),
    budget_is_not_strict_status: clockodoCommon.keepYesNo({
      displayName: 'Soft Budget Status',
      description: 'Yes: may be exceeded. Needs a Budget.',
      width: 'half',
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
    completed: clockodoCommon.legacyCheckbox({
      displayName: 'Completed',
      statusName: 'Completed Status',
    }),
    completed_status: clockodoCommon.keepYesNo({
      displayName: 'Completed Status',
      description: 'Yes completes it (needs a billable entry). No reopens it.',
    }),
    billed_amount: Property.Number({
      displayName: 'Billed Amount',
      description: 'Not used: Clockodo no longer has a billed amount.',
      required: false,
      advanced: true,
    }),
    billing_complete: clockodoCommon.legacyCheckbox({
      displayName: 'Billing Complete',
      statusName: 'Billing Complete Status',
    }),
    billing_complete_status: clockodoCommon.keepYesNo({
      displayName: 'Billing Complete Status',
      description: 'Marks all entries of this project as billed (Yes) or not billed (No).',
    }),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.project_id, field: 'Project' });
    const client = makeClient(auth.props);
    const budget_input = {
      amount: propsValue.budget,
      is_hours: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.budget_is_hours, status: propsValue.budget_is_hours_status, field: 'Budget in Hours Status' }),
      is_not_strict: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.budget_is_not_strict, status: propsValue.budget_is_not_strict_status, field: 'Soft Budget Status' }),
    };
    const stored_budget = clockodoRequests.needsStoredBudget(budget_input) ? (await client.getProject(id)).budget : undefined;
    return client.updateProjectAndCompletion({
      id,
      request: clockodoRequests.projectUpdateBody({
        name: propsValue.name || undefined,
        customers_id: clockodoRequests.parseOptionalId({ value: propsValue.customer_id, field: 'Customer' }),
        number: emptyToNull(propsValue.number),
        active: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.active, status: propsValue.active_status, field: 'Active Status' }),
        billable_default: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.billable, status: propsValue.billable_status, field: 'Billable Status' }),
        note: emptyToNull(propsValue.note),
        budget_input,
        stored_budget,
      }),
      completed: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.completed, status: propsValue.completed_status, field: 'Completed Status' }),
      billing: clockodoRequests.projectBilling({
        billed: clockodoRequests.checkboxOrStatus({
          checkbox: propsValue.billing_complete,
          status: propsValue.billing_complete_status,
          field: 'Billing Complete Status',
        }),
      }),
    });
  },
});
