import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, makeClient, deletedResult } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'delete_customer',
  classification: 'DESTRUCTIVE',
  displayName: 'Delete Customer',
  description: 'Permanently deletes a customer in Clockodo. The customer must be set inactive first (Update Customer › Active Status = No).',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.deleted,
  aiMetadata: {
    description:
      'Permanently deletes a Clockodo customer identified by its numeric customer_id, together with all of its time entries. Clockodo only deletes inactive customers: set it inactive first (Update Customer with Active Status = No), otherwise it fails with "The resource must be inactive". Not idempotent: a second call for the same id fails because the customer no longer exists.',
    idempotent: false,
  },
  props: {
    warning: Property.MarkDown({
      value: 'This cannot be undone. All time entries of the customer are deleted too. First delete its projects, then set **Active Status** to No in **Update Customer**.',
      variant: MarkdownVariant.WARNING,
    }),
    customer_id: {
      ...clockodoCommon.customer_id(true, false),
      description: 'Only inactive customers are listed.',
    },
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.customer_id, field: 'Customer' });
    await makeClient(auth.props).deleteCustomer(id);
    return deletedResult(id);
  },
});
