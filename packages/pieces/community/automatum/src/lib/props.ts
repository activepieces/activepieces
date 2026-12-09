import { Property } from '@activepieces/pieces-framework';
import { automatumAuth } from './auth';
import { customerLabel, listAll, PATHS } from './common';

export const customerDropdown = Property.Dropdown({
  auth: automatumAuth,
  displayName: 'Customer',
  description: 'The Automatum customer.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { disabled: true, placeholder: 'Connect your Automatum account first', options: [] };
    }
    try {
      const customers = await listAll(auth.props, PATHS.customers);
      return {
        disabled: false,
        options: customers.map((c) => ({ label: customerLabel(c), value: String(c['id']) })),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { disabled: true, placeholder: `Could not load customers: ${message}`, options: [] };
    }
  },
});
