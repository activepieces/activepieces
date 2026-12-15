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
  props: {
    project_id: clockodoCommon.project_id(true, false, null),
    customer_id: clockodoCommon.customer_id(false),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The name as shown in Clockodo.',
      placeholder: 'e.g. Website relaunch',
      required: false,
    }),
    number: Property.ShortText({
      displayName: 'Number',
      description: 'Optional reference number of your own.',
      placeholder: 'e.g. P-2026-01',
      required: false,
    }),
    active: Property.Checkbox({
      displayName: 'Active',
      description: 'Tick to set to yes. Leaving it unticked changes nothing — use Active Status to set no.',
      required: false,
    }),
    active_status: clockodoCommon.keepYesNo({
      displayName: 'Active Status',
      description: 'Yes or No overrides the checkbox above. Keep or empty follows the checkbox: ticked sets yes, unticked leaves it unchanged.',
    }),
    billable: Property.Checkbox({
      displayName: 'Billable',
      description: 'Tick to set to yes. Leaving it unticked changes nothing — use Billable Status to set no.',
      required: false,
    }),
    billable_status: clockodoCommon.keepYesNo({
      displayName: 'Billable Status',
      description: 'Yes or No overrides the checkbox above. Keep or empty follows the checkbox: ticked sets yes, unticked leaves it unchanged.',
    }),
    budget: Property.Number({
      displayName: 'Budget',
      description: 'Budget amount, in the stored budget type unless "Budget in hours?" / the Status dropdowns below change it.',
      placeholder: 'e.g. 5000',
      required: false,
    }),
    budget_is_hours: Property.Checkbox({
      displayName: 'Budget in hours?',
      description: 'Tick to set the budget in hours (needs Budget). Unticked keeps the stored type; use Budget in Hours Status = No to switch to money.',
      required: false,
    }),
    budget_is_not_strict: Property.Checkbox({
      displayName: 'Soft Budget',
      description: 'Tick to make the budget soft (may be exceeded; needs Budget). Unticked keeps the stored type; use Soft Budget Status = No for a hard budget.',
      required: false,
    }),
    budget_is_hours_status: clockodoCommon.keepYesNo({
      displayName: 'Budget in Hours Status',
      description: 'Yes sets the budget in hours, No in money (needs Budget); overrides the checkbox above. Keep or empty follows the checkbox: ticked sets hours, unticked keeps the stored type.',
    }),
    budget_is_not_strict_status: clockodoCommon.keepYesNo({
      displayName: 'Soft Budget Status',
      description: 'Yes makes the budget soft, No hard (needs Budget); overrides the checkbox above. Keep or empty follows the checkbox: ticked makes it soft, unticked keeps the stored type.',
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Optional internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
    completed: Property.Checkbox({
      displayName: 'Completed',
      description: 'Tick to mark the project completed (Clockodo needs at least one billable entry on it). Leaving it unticked changes nothing — use Completed Status = No to reopen it.',
      required: false,
    }),
    completed_status: clockodoCommon.keepYesNo({
      displayName: 'Completed Status',
      description: 'Yes marks the project completed and No reopens it, overriding the checkbox above. Keep or empty follows the checkbox: ticked marks it completed, unticked leaves it unchanged.',
    }),
    billed_amount: Property.Number({
      displayName: 'Billed Amount',
      description: 'Not used: Clockodo no longer has a billed amount (use Billing Complete). Kept so older flows keep working.',
      required: false,
    }),
    billing_complete: Property.Checkbox({
      displayName: 'Billing Complete',
      description: 'Marks all entries of this project as billed (Yes) or not billed (No). Tick for Yes; leaving it unticked changes nothing — use Billing Complete Status for No.',
      required: false,
    }),
    billing_complete_status: clockodoCommon.keepYesNo({
      displayName: 'Billing Complete Status',
      description: 'Marks all entries of this project as billed (Yes) or not billed (No); overrides the checkbox above. Keep or empty follows the checkbox: ticked marks them billed, unticked leaves them unchanged.',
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
