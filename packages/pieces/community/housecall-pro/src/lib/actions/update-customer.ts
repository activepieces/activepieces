import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";
import * as z from 'zod/mini'
import { propsValidation } from "@activepieces/pieces-common";

export const updateCustomer = createAction({
  auth: housecallProAuth,
  name: 'update_customer',
  classification: 'WRITE',
  displayName: 'Update Customer',
  description: "Updates a customer's details.",
  audience: 'both',
  aiMetadata: {
    description: 'Update fields on an existing Housecall Pro customer identified by customer ID; only supplied fields change. Effectively idempotent because it targets a stable ID, but note that providing tags replaces the existing tag set rather than appending; to remove every tag, leave tags empty and set clear_tags. To create a new customer use Create Customer instead.',
    idempotent: true,
  },
  props: {
    info: Property.MarkDown({
      value: 'Empty fields keep their current value; Notifications is always sent.',
      variant: MarkdownVariant.INFO,
    }),
    customer_id: Property.ShortText({
      displayName: 'Customer ID',
      description: 'ID of the customer, e.g. from a Get Customers step.',
      required: true,
    }),
    first_name: Property.ShortText({
      displayName: 'First Name',
      required: false,
      width: 'half',
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      required: false,
      width: 'half',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: false,
      width: 'half',
    }),
    mobile_number: Property.ShortText({
      displayName: 'Mobile Number',
      placeholder: '+15551234567',
      required: false,
      width: 'half',
    }),
    home_number: Property.ShortText({
      displayName: 'Home Number',
      placeholder: '+15551234567',
      required: false,
      width: 'half',
    }),
    work_number: Property.ShortText({
      displayName: 'Work Number',
      placeholder: '+15551234567',
      required: false,
      width: 'half',
    }),
    company: Property.ShortText({
      displayName: 'Company',
      required: false,
      width: 'half',
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Tag names to set; replaces the current tags.',
      required: false,
    }),
    clear_tags: Property.Checkbox({
      displayName: 'Remove All Tags',
      description: 'Removes the current tags when Tags is empty.',
      required: false,
      defaultValue: false,
    }),
    notifications_enabled: Property.Checkbox({
      displayName: 'Notifications',
      description: "Unticked turns this customer's notifications off.",
      required: false,
    }),
    lead_source: Property.ShortText({
      displayName: 'Lead Source',
      placeholder: 'Google',
      required: false,
      width: 'half',
    }),
    addresses: Property.Array({
      displayName: 'Addresses',
      description: 'Each address object must include its id.',
      required: false,
    }),
  },
  propertyGroups: [
    { key: 'customer', display: 'section', label: 'Customer to Update', icon: 'users', props: ['info', 'customer_id'] },
    { key: 'name', display: 'section', label: 'Name', icon: 'user', props: ['first_name', 'last_name'] },
    { key: 'contact', display: 'section', label: 'Contact', icon: 'send', props: ['email', 'mobile_number', 'home_number', 'work_number'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'text', props: ['company', 'lead_source', 'notes', 'tags', 'clear_tags', 'addresses', 'notifications_enabled'] },
  ],

  async run({ auth, propsValue }) {
    const customerId = propsValue.customer_id;

    const filledFields = CUSTOMER_FIELDS.map((key) => [key, propsValue[key]]).filter(([, value]) => hasValue({ value }));
    const cleanUpdateData: Record<string, unknown> = {
      ...(propsValue.clear_tags ? { tags: [] } : {}),
      ...Object.fromEntries(filledFields),
    };

    await propsValidation.validateZod(cleanUpdateData, {
      email: z.optional(z.string().check(z.email())),
      mobile_number: z.optional(z.string().check(z.regex(/^\+?[1-9]\d{1,14}$/))),
      home_number: z.optional(z.string().check(z.regex(/^\+?[1-9]\d{1,14}$/))),
      work_number: z.optional(z.string().check(z.regex(/^\+?[1-9]\d{1,14}$/))),
    });

    const response = await makeHousecallProRequest(
      auth,
      `/customers/${customerId}`,
      HttpMethod.PUT,
      cleanUpdateData
    );

    return response.body;
  },
});

function hasValue({ value }: { value: unknown }): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'string') {
    return value.trim().length > 0;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return true;
}

const CUSTOMER_FIELDS = [
  'first_name',
  'last_name',
  'email',
  'mobile_number',
  'home_number',
  'work_number',
  'company',
  'notes',
  'tags',
  'notifications_enabled',
  'lead_source',
  'addresses',
] as const;
