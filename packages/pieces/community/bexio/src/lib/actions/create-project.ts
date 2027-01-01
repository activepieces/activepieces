import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const createProjectAction = createAction({
  auth: bexioAuth,
  name: 'create_project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Create a new project',
  audience: 'human',
  outputSchema: bexioOutputSchemas.projectOutputSchema,
  aiMetadata: { description: 'Creates a new Bexio project linked to a contact, with status, type, responsible user, optional dates, and optional invoicing/budget settings. Use to set up a project before tracking time or billing against it. Requires a name, project status, project type, contact, and user. Not idempotent: each call creates a separate project.', idempotent: false },
  props: {
    document_nr: Property.ShortText({
      displayName: 'Project Number',
      description: 'Needed only when automatic numbering is off in Bexio.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Project Name',
      required: true,
    }),
    start_date: Property.DateTime({
      displayName: 'Start Date',
      required: false,
      width: 'half',
    }),
    end_date: Property.DateTime({
      displayName: 'End Date',
      required: false,
      width: 'half',
    }),
    comment: Property.LongText({
      displayName: 'Comment',
      required: false,
      advanced: true,
    }),
    pr_state_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Status',
      required: true,
      width: 'half',
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const states = await client.get<Array<{ id: number; name: string }>>('/2.0/pr_project_state');

          return {
            disabled: false,
            options: states.map((state) => ({
              label: state.name,
              value: state.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load project statuses',
            options: [],
          };
        }
      },
    }),
    pr_project_type_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Project Type',
      required: true,
      width: 'half',
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const types = await client.get<Array<{ id: number; name: string }>>('/2.0/pr_project_type');

          return {
            disabled: false,
            options: types.map((type) => ({
              label: type.name,
              value: type.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load project types',
            options: [],
          };
        }
      },
    }),
    contact_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Contact',
      description: 'Customer the project is for.',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const contacts = await client.get<Array<{
            id: number;
            contact_type_id: number;
            name_1: string;
            name_2?: string | null;
            nr?: string | null;
          }>>('/2.0/contact');

          return {
            disabled: false,
            options: contacts.map((contact) => {
              const name = contact.name_2
                ? `${contact.name_2} ${contact.name_1}`
                : contact.name_1;
              const label = contact.nr ? `${name} (#${contact.nr})` : name;
              return {
                label,
                value: contact.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load contacts',
            options: [],
          };
        }
      },
    }),
    contact_sub_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Contact Person',
      description: 'Person at the contact for this project.',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const contacts = await client.get<Array<{
            id: number;
            contact_type_id: number;
            name_1: string;
            name_2?: string | null;
            nr?: string | null;
          }>>('/2.0/contact');

          return {
            disabled: false,
            options: contacts.map((contact) => {
              const name = contact.name_2
                ? `${contact.name_2} ${contact.name_1}`
                : contact.name_1;
              const label = contact.nr ? `${name} (#${contact.nr})` : name;
              return {
                label,
                value: contact.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load contacts',
            options: [],
          };
        }
      },
    }),
    pr_invoice_type_id: Property.StaticDropdown({
      displayName: 'Invoicing',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Hourly Rate per Activity', value: 1 },
          { label: 'Hourly Rate per Employee', value: 2 },
          { label: 'Hourly Rate per Project', value: 3 },
          { label: 'Fixed Price', value: 4 },
        ],
      },
    }),
    pr_invoice_type_amount: Property.ShortText({
      displayName: 'Invoicing Amount',
      description: 'Used with Hourly Rate per Project or Fixed Price.',
      placeholder: '150',
      required: false,
    }),
    pr_budget_type_id: Property.StaticDropdown({
      displayName: 'Budget',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Total Budget Costs', value: 1 },
          { label: 'Total Budget Hours', value: 2 },
          { label: 'Budget per Activity', value: 3 },
          { label: 'Budget per Employee', value: 4 },
        ],
      },
    }),
    pr_budget_type_amount: Property.ShortText({
      displayName: 'Budget Amount',
      description: 'Used with Total Budget Costs or Total Budget Hours.',
      placeholder: '5000',
      required: false,
    }),
    user_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Responsible User',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const users = await client.get<Array<{
            id: number;
            firstname?: string | null;
            lastname?: string | null;
            email: string;
          }>>('/3.0/users');

          return {
            disabled: false,
            options: users.map((user) => {
              const name = user.firstname && user.lastname
                ? `${user.firstname} ${user.lastname}`
                : user.email;
              return {
                label: name,
                value: user.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load users',
            options: [],
          };
        }
      },
    }),
  },
  propertyGroups: [
    { key: 'project', display: 'section', label: 'Project', icon: 'type', props: ['name', 'pr_state_id', 'pr_project_type_id', 'document_nr', 'user_id'] },
    { key: 'schedule', display: 'section', label: 'Schedule', icon: 'calendar', props: ['start_date', 'end_date'] },
    { key: 'customer', display: 'section', label: 'Customer', icon: 'users', props: ['contact_id', 'contact_sub_id'] },
    { key: 'billing', display: 'section', label: 'Billing', icon: 'sliders', props: ['pr_invoice_type_id', 'pr_invoice_type_amount', 'pr_budget_type_id', 'pr_budget_type_amount'] },
  ],
  async run({ auth, propsValue }) {
    const client = new BexioClient(auth);
    const props = propsValue;

    const requestBody: Record<string, unknown> = {
      name: props['name'],
      pr_state_id: props['pr_state_id'],
      pr_project_type_id: props['pr_project_type_id'],
      contact_id: props['contact_id'],
      user_id: props['user_id'],
    };

    if (props['document_nr']) {
      requestBody['document_nr'] = props['document_nr'];
    }
    if (props['start_date']) {
      // Convert DateTime to ISO string format expected by API
      const startDate = props['start_date'] as string;
      requestBody['start_date'] = startDate;
    }
    if (props['end_date']) {
      // Convert DateTime to ISO string format expected by API
      const endDate = props['end_date'] as string;
      requestBody['end_date'] = endDate;
    }
    if (props['comment']) {
      requestBody['comment'] = props['comment'];
    }
    if (props['contact_sub_id']) {
      requestBody['contact_sub_id'] = props['contact_sub_id'];
    }
    if (props['pr_invoice_type_id']) {
      requestBody['pr_invoice_type_id'] = props['pr_invoice_type_id'];
    }
    if (props['pr_invoice_type_amount']) {
      requestBody['pr_invoice_type_amount'] = props['pr_invoice_type_amount'];
    }
    if (props['pr_budget_type_id']) {
      requestBody['pr_budget_type_id'] = props['pr_budget_type_id'];
    }
    if (props['pr_budget_type_amount']) {
      requestBody['pr_budget_type_amount'] = props['pr_budget_type_amount'];
    }

    const response = await client.post<{
      id: number;
      uuid: string;
      nr: string;
      name: string;
      pr_state_id: number;
      pr_project_type_id: number;
      contact_id: number;
      user_id: number;
    }>('/2.0/pr_project', requestBody);

    return response;
  },
});

