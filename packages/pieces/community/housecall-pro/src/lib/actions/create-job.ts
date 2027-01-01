import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";

export const createJob = createAction({
  auth: housecallProAuth,
  name: 'create_job',
  classification: 'WRITE',
  displayName: 'Create Job',
  description: 'Creates a job for an existing customer and address.',
  audience: 'both',
  aiMetadata: {
    description: 'Create a new Housecall Pro job for an existing customer and address, with optional schedule, assigned employees, tags, line items, and pricing/job fields. Not idempotent: each call creates a separate job. Requires existing customer ID and address ID; the customer and address must be created first.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'who', label: 'Customer and Address', display: 'section', icon: 'users', props: ['customer_id', 'address_id'] },
    { key: 'schedule', label: 'Schedule', display: 'section', icon: 'calendar', props: ['scheduled_start', 'scheduled_end', 'arrival_window', 'assigned_employee_ids'] },
    { key: 'details', label: 'Details', display: 'section', icon: 'text', props: ['invoice_number', 'lead_source', 'notes', 'tags', 'line_items'] },
  ],
  props: {
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description: 'ID of the customer, e.g. from a Get Customers step.',
      required: true,
    }),
    address_id: Property.ShortText({
      displayName: 'Address ID',
      description: 'ID of the address, e.g. from a Get Customer Addresses step.',
      required: true,
    }),
    invoice_number: Property.Number({
      displayName: 'Invoice Number',
      description: 'Must be unique. Leave empty to number it automatically.',
      required: false,
    }),
    scheduled_start: Property.DateTime({
      displayName: 'Scheduled Start',
      width: 'half',
      required: false,
    }),
    scheduled_end: Property.DateTime({
      displayName: 'Scheduled End',
      width: 'half',
      required: false,
    }),
    arrival_window: Property.Number({
      displayName: 'Arrival Window',
      description: 'Length of the customer\'s arrival window, in minutes.',
      required: false,
    }),
    assigned_employee_ids: Property.Array({
      displayName: 'Assigned Employee IDs',
      description: 'IDs of the employees to assign.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Tag names to add.',
      required: false,
    }),
    lead_source: Property.ShortText({
      displayName: 'Lead Source',
      placeholder: 'Google',
      required: false,
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      required: false,
    }),
    line_items: Property.Array({
      displayName: 'Line Items',
      description: 'Each item is a line item object with name, unit_price (in cents) and quantity.',
      required: false,
    }),
    pricing_form: Property.Json({
      displayName: 'Pricing Form',
      description: 'Pricing form object with field and option IDs.',
      required: false,
      advanced: true,
    }),
    job_fields: Property.Json({
      displayName: 'Job Fields',
      description: 'Object with job_type_id and business_unit_id.',
      required: false,
      advanced: true,
    }),
  },

  async run({ auth, propsValue }) {
    const jobData: Record<string, any> = {
      customer_id: propsValue['customer_id'],
      address_id: propsValue['address_id'],
    };

    if (propsValue['invoice_number'] !== undefined) {
      jobData['invoice_number'] = propsValue['invoice_number'];
    }

    // Build schedule object if any schedule fields are provided
    if (propsValue['scheduled_start'] || propsValue['scheduled_end'] || propsValue['arrival_window'] !== undefined) {
      jobData['schedule'] = {};
      if (propsValue['scheduled_start']) {
        jobData['schedule']['scheduled_start'] = propsValue['scheduled_start'];
      }
      if (propsValue['scheduled_end']) {
        jobData['schedule']['scheduled_end'] = propsValue['scheduled_end'];
      }
      if (propsValue['arrival_window'] !== undefined) {
        jobData['schedule']['arrival_window'] = propsValue['arrival_window'];
      }
    }

    if (propsValue['assigned_employee_ids'] && propsValue['assigned_employee_ids'].length > 0) {
      jobData['assigned_employee_ids'] = propsValue['assigned_employee_ids'] as string[];
    }
    if (propsValue['tags'] && propsValue['tags'].length > 0) {
      jobData['tags'] = propsValue['tags'] as string[];
    }
    if (propsValue['lead_source']) {
      jobData['lead_source'] = propsValue['lead_source'];
    }
    if (propsValue['notes']) {
      jobData['notes'] = propsValue['notes'];
    }
    if (propsValue['line_items']) {
      jobData['line_items'] = propsValue['line_items'];
    }
    if (propsValue['pricing_form']) {
      jobData['pricing_form'] = propsValue['pricing_form'];
    }
    if (propsValue['job_fields']) {
      jobData['job_fields'] = propsValue['job_fields'];
    }

    const response = await makeHousecallProRequest(
      auth,
      '/jobs',
      HttpMethod.POST,
      jobData
    );

    return response.body;
  },
});
