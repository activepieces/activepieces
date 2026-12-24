import { Property } from '@activepieces/pieces-framework';
import { flowluCommon } from '.';

export const flowluProps = {
  task: {
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    priority: Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      width: 'half',
      options: {
        disabled: false,
        options: [
          {
            label: 'Low',
            value: 1,
          },
          {
            label: 'Medium',
            value: 2,
          },
          {
            label: 'High',
            value: 3,
          },
        ],
      },
    }),
    plan_start_date: Property.DateTime({
      displayName: 'Start Date',
      required: false,
      width: 'half',
    }),
    deadline: Property.DateTime({
      displayName: 'End Date',
      required: false,
      width: 'half',
    }),
    deadline_allowchange: Property.Checkbox({
      displayName: 'Assignee Can Change End Date',
      required: false,
      defaultValue: false,
    }),
    task_checkbyowner: Property.Checkbox({
      displayName: 'Needs Owner Approval',
      description: 'The owner must approve the task before it is completed.',
      required: false,
      defaultValue: false,
    }),
    responsible_id: flowluCommon.halfWidth(
      flowluCommon.user_id(false, 'Assignee')
    ),
    owner_id: flowluCommon.halfWidth(flowluCommon.user_id(false, 'Owner')),
    type: Property.StaticDropdown({
      displayName: 'Task Type',
      required: false,
      defaultValue: 0,
      width: 'half',
      options: {
        disabled: false,
        options: [
          {
            label: 'Task',
            value: 0,
          },
          {
            label: 'Inbox',
            value: 1,
          },
          {
            label: 'Event',
            value: 20,
          },
          {
            label: 'Task template',
            value: 30,
          },
        ],
      },
    }),
    workflow_id: flowluCommon.halfWidth(flowluCommon.workflow_id(false)),
    workflow_stage_id: flowluCommon.halfWidth(
      flowluCommon.workflow_stage_id(false)
    ),
    project_id: flowluCommon.project_id(
      false,
      'Project',
      'Links the task to this project.'
    ),
    crm_account_id: flowluCommon.account_id(
      false,
      'CRM Account',
      'Links the task to this CRM contact or organization.'
    ),
  },
  account: {
    owner_id: flowluCommon.user_id(false, 'Owner'),
    account_category_id: flowluCommon.halfWidth(
      flowluCommon.account_category_id(false)
    ),
    industry_id: flowluCommon.halfWidth(flowluCommon.industry_id(false)),
    web: Property.ShortText({
      displayName: 'Website',
      required: false,
      placeholder: 'https://example.com',
      width: 'half',
    }),
    email: Property.ShortText({
      displayName: 'Email',
      required: false,
      placeholder: 'name@example.com',
      width: 'half',
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      required: false,
      placeholder: '+1 555 123 4567',
      width: 'half',
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    vat: Property.ShortText({
      displayName: 'VAT or Tax ID',
      required: false,
    }),
    bank_details: Property.LongText({
      displayName: 'Bank Details',
      required: false,
    }),
    telegram: Property.ShortText({
      displayName: 'Telegram',
      required: false,
      width: 'half',
    }),
    skype: Property.ShortText({
      displayName: 'Skype',
      required: false,
    }),
    link_google: Property.ShortText({
      displayName: 'Google+',
      description:
        'Not saved: Google+ was shut down and Flowlu has no field for it.',
      required: false,
      advanced: true,
    }),
    link_facebook: Property.ShortText({
      displayName: 'Facebook',
      required: false,
      placeholder: 'facebook.com/acme',
      width: 'half',
    }),
    link_linkedin: Property.ShortText({
      displayName: 'LinkedIn',
      required: false,
      placeholder: 'linkedin.com/in/jane',
      width: 'half',
    }),
    link_instagram: Property.ShortText({
      displayName: 'Instagram',
      required: false,
      placeholder: 'https://instagram.com/acme',
    }),
    billing_country: Property.ShortText({
      displayName: 'Billing Country',
      required: false,
      width: 'half',
    }),
    billing_state: Property.ShortText({
      displayName: 'Billing State',
      required: false,
      width: 'half',
    }),
    billing_city: Property.ShortText({
      displayName: 'Billing City',
      required: false,
      width: 'half',
    }),
    billing_zip: Property.ShortText({
      displayName: 'Billing Postal Code',
      required: false,
      width: 'half',
    }),
    billing_address_line_1: Property.ShortText({
      displayName: 'Billing Address Line 1',
      required: false,
    }),
    billing_address_line_2: Property.ShortText({
      displayName: 'Billing Address Line 2',
      required: false,
    }),
    billing_address_line_3: Property.ShortText({
      displayName: 'Billing Address Line 3',
      required: false,
    }),
    shipping_country: Property.ShortText({
      displayName: 'Shipping Country',
      required: false,
      width: 'half',
    }),
    shipping_state: Property.ShortText({
      displayName: 'Shipping State',
      required: false,
      width: 'half',
    }),
    shipping_city: Property.ShortText({
      displayName: 'Shipping City',
      required: false,
      width: 'half',
    }),
    shipping_zip: Property.ShortText({
      displayName: 'Shipping Postal Code',
      required: false,
      width: 'half',
    }),
    shipping_address_line_1: Property.ShortText({
      displayName: 'Shipping Address Line 1',
      required: false,
    }),
    shipping_address_line_2: Property.ShortText({
      displayName: 'Shipping Address Line 2',
      required: false,
    }),
    shipping_address_line_3: Property.ShortText({
      displayName: 'Shipping Address Line 3',
      required: false,
    }),
  },
  opportunity: {
    budget: Property.Number({
      displayName: 'Amount',
      required: false,
      width: 'half',
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    source_id: flowluCommon.halfWidth(flowluCommon.source_id(false)),
    start_date: Property.DateTime({
      displayName: 'Start Date',
      required: false,
      description: 'Only the date is saved.',
      width: 'half',
    }),
    deadline: Property.DateTime({
      displayName: 'End Date',
      required: false,
      description: 'Only the date is saved.',
      width: 'half',
    }),
    assignee_id: flowluCommon.user_id(false, 'Assignee'),
    customer_id: flowluCommon.account_id(
      false,
      'Customer',
      'The organization or contact this opportunity is for.'
    ),
    contact_id: flowluCommon.contact_id(
      false,
      'Contact Person',
      'The person to talk to at the customer organization.'
    ),
    pipeline_id: flowluCommon.halfWidth(flowluCommon.pipeline_id(false)),
    pipeline_stage_id: flowluCommon.halfWidth(
      flowluCommon.pipeline_stage_id(false)
    ),
  },
};

export const flowluWire = {
  fieldsOnly: (props: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(props).filter(([key]) => !NON_FIELD_KEYS.includes(key))
    ),
  account: (props: Record<string, unknown>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(props)
        .filter(([key]) => !DROPPED_ACCOUNT_FIELDS.includes(key))
        .map(([key, value]) => [LEGACY_ACCOUNT_FIELDS[key] ?? key, value])
    ),
};

const LEGACY_ACCOUNT_FIELDS: Record<string, string> = {
  vat: 'VAT',
  skype: 'social_network_link_1',
  link_facebook: 'social_network_link_3',
  link_linkedin: 'social_network_link_5',
  link_instagram: 'social_network_link_6',
};

const NON_FIELD_KEYS = ['auth'];

const DROPPED_ACCOUNT_FIELDS = ['id', 'link_google', ...NON_FIELD_KEYS];
