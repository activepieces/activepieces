import { createAction, Property } from "@activepieces/pieces-framework";
import { housecallProAuth, makeHousecallProRequest } from "../common";
import { HttpMethod } from "@activepieces/pieces-common";
import * as z from 'zod/mini'
import { propsValidation } from "@activepieces/pieces-common";
import { MarkdownVariant } from '@activepieces/pieces-framework';

export const createCustomer = createAction({
  auth: housecallProAuth,
  name: 'create_customer',
  classification: 'WRITE',
  displayName: 'Create Customer',
  description: 'Creates a customer in Housecall Pro.',
  audience: 'both',
  aiMetadata: {
    description: 'Create a new Housecall Pro customer record with contact details, tags, and optional inline addresses. Not idempotent: each call creates a separate customer, so repeating it can produce duplicates. At least one of first name, last name, email, mobile/home/work number is required. To change an existing customer use Update Customer.',
    idempotent: false,
  },
  props: {
    info:Property.MarkDown({
      value:'Fill in at least a name, email or phone number.',
      variant:MarkdownVariant.INFO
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
    notifications_enabled: Property.Checkbox({
      displayName: 'Notifications',
      description: 'Send this customer notifications from Housecall Pro.',
      required: false,
      defaultValue: true,
    }),
    lead_source: Property.ShortText({
      displayName: 'Lead Source',
      placeholder: 'Google',
      required: false,
      width: 'half',
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      required: false,
      description: 'Tag names to add.',
    }),
    addresses: Property.Array({
      displayName: 'Addresses',
      required: false,
      description: 'Each item is an object with street, city, state, zip and country.',
    }),
  },
  propertyGroups: [
    { key: 'name', display: 'section', label: 'Name', icon: 'user', props: ['info', 'first_name', 'last_name'] },
    { key: 'contact', display: 'section', label: 'Contact', icon: 'send', props: ['email', 'mobile_number', 'home_number', 'work_number'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'text', props: ['company', 'lead_source', 'notes', 'tags', 'addresses', 'notifications_enabled'] },
  ],

  async run({ auth, propsValue }) {
    // Validate that at least one required field is provided
    const hasRequiredField = 
      propsValue['first_name'] || 
      propsValue['last_name'] || 
      propsValue['email'] || 
      propsValue['mobile_number'] || 
      propsValue['home_number'] || 
      propsValue['work_number'];

    if (!hasRequiredField) {
      throw new Error('At least one of: First Name, Last Name, Email, Mobile Number, Home Number, Work Number is required');
    }

    await propsValidation.validateZod(propsValue, {
      email: z.optional(z.string().check(z.email())),
      mobile_number: z.optional(z.string().check(z.regex(/^\+?[1-9]\d{1,14}$/))),
      home_number: z.optional(z.string().check(z.regex(/^\+?[1-9]\d{1,14}$/))),
      work_number: z.optional(z.string().check(z.regex(/^\+?[1-9]\d{1,14}$/))),
    });

    const customerData: Record<string, any> = {};

    if (propsValue['first_name']) customerData['first_name'] = propsValue['first_name'];
    if (propsValue['last_name']) customerData['last_name'] = propsValue['last_name'];
    if (propsValue['email']) customerData['email'] = propsValue['email'];
    if (propsValue['mobile_number']) customerData['mobile_number'] = propsValue['mobile_number'];
    if (propsValue['home_number']) customerData['home_number'] = propsValue['home_number'];
    if (propsValue['work_number']) customerData['work_number'] = propsValue['work_number'];
    if (propsValue['company']) customerData['company'] = propsValue['company'];
    if (propsValue['notifications_enabled'] !== undefined) customerData['notifications_enabled'] = propsValue['notifications_enabled'];
    if (propsValue['lead_source']) customerData['lead_source'] = propsValue['lead_source'];
    if (propsValue['notes']) customerData['notes'] = propsValue['notes'];
    if (propsValue['tags']) customerData['tags'] = propsValue['tags'] as string[];
    if (propsValue['addresses']) customerData['addresses'] = propsValue['addresses'];

    const response = await makeHousecallProRequest(
      auth,
      '/customers',
      HttpMethod.POST,
      customerData
    );

    return response.body;
  },
});
