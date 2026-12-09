import { Property, createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroCreateRepeatingSalesInvoice = createAction({
  auth: xeroAuth,
  name: 'xero_create_repeating_sales_invoice',
  classification: 'WRITE',
  displayName: 'Create Repeating Sales Invoice',
  description: 'Creates a sales invoice that Xero repeats on a schedule.',
  audience: 'both',
  aiMetadata: {
    description:
      'Set up a recurring accounts-receivable (ACCREC) sales invoice template in Xero that auto-generates invoices on a weekly or monthly schedule. Pick this for subscriptions or retainers that bill a contact on a repeating cadence, not for a single invoice (use Create Invoice for that). Not idempotent: each call creates another recurring template; the schedule unit constrains which due-date types are valid.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.repeatingInvoiceEnvelope,
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_dropdown(true),
    schedule_period: Property.Number({
      displayName: 'Repeat Every',
      description: 'How many units between invoices, such as 1 for every week.',
      required: true,
    }),
    schedule_unit: Property.StaticDropdown({
      displayName: 'Unit',
      required: true,
      display: 'cards',
      options: { options: [
        { label: 'Weekly', value: 'WEEKLY', description: 'Every N weeks', icon: 'calendar' },
        { label: 'Monthly', value: 'MONTHLY', description: 'Every N months', icon: 'calendar' },
      ]},
    }),
    due_date: Property.Number({
      displayName: 'Due Day',
      description: 'Day number used with Due Date Type, such as 20.',
      required: true,
    }),
    due_date_type: Property.Dropdown({
      auth: xeroAuth,
      displayName: 'Due Date Type',
      required: true,
      refreshers: ['schedule_unit'],
      options: async ({ propsValue, schedule_unit }) => {
        const unitRaw = schedule_unit ?? (propsValue as Record<string, any>)?.['schedule_unit'];
        const unit = typeof unitRaw === 'string' ? unitRaw : unitRaw?.value;
        const all = [
          { label: 'Of Current Month', value: 'OFCURRENTMONTH' },
          { label: 'Of Following Month', value: 'OFFOLLOWINGMONTH' },
          { label: 'Days After Bill Date', value: 'DAYSAFTERBILLDATE' },
          { label: 'Days After Bill Month', value: 'DAYSAFTERBILLMONTH' },
        ];
        let options = all;
        if (unit === 'WEEKLY') {
          options = all.filter((o) => o.value === 'DAYSAFTERBILLDATE' || o.value === 'OFFOLLOWINGMONTH');
        } else if (unit === 'MONTHLY') {
          options = all.filter((o) => o.value === 'OFCURRENTMONTH' || o.value === 'OFFOLLOWINGMONTH');
        }
        return { disabled: false, options };
      },
    }),
    start_date: Property.ShortText({
      displayName: 'Start Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
      required: true,
    }),
    end_date: Property.ShortText({
      displayName: 'End Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-12-31',
      width: 'half',
      required: false,
    }),
    line_amount_types: Property.StaticDropdown({
      displayName: 'Line Amount Types',
      description: 'Whether unit amounts include tax.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Tax Exclusive', value: 'Exclusive', description: 'Tax added', icon: 'tag' },
          { label: 'Tax Inclusive', value: 'Inclusive', description: 'Tax included', icon: 'tag' },
          { label: 'No Tax', value: 'NoTax', description: 'No tax', icon: 'blank' },
        ],
      },
      defaultValue: 'Exclusive',
    }),
    currency_code: halfWidth({ prop: props.currency_code(true) }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: true,
      display: 'cards',
      options: { options: [
        { label: 'Draft', value: 'DRAFT', description: 'Saved only', icon: 'file' },
        { label: 'Authorised', value: 'AUTHORISED', description: 'Ready to send', icon: 'send' },
      ]},
      defaultValue: 'DRAFT',
    }),
    reference: Property.ShortText({ displayName: 'Reference', required: false }),
    branding_theme_id: halfWidth({ prop: props.branding_theme_id(false) }),
    approved_for_sending: Property.Checkbox({ displayName: 'Approved For Sending', description: 'Authorised invoices are emailed automatically.', required: false, defaultValue: false }),
    send_copy: Property.Checkbox({ displayName: 'Send Copy', description: 'Sends you a copy of each email.', required: false, defaultValue: false }),
    mark_as_sent: Property.Checkbox({ displayName: 'Mark As Sent', description: 'Marks each invoice as sent.', required: false, defaultValue: false }),
    include_pdf: Property.Checkbox({ displayName: 'Include PDF', description: 'Attaches the invoice PDF to the email.', required: false, defaultValue: false }),
    line_items: Property.Array({
      displayName: 'Line Items',
      required: true,
      properties: {
        Description: Property.ShortText({ displayName: 'Description', required: true }),
        Quantity: Property.Number({ displayName: 'Quantity', required: false }),
        UnitAmount: Property.Number({ displayName: 'Unit Amount', required: false }),
        AccountCode: Property.ShortText({ displayName: 'Account Code', required: false }),
        ItemCode: Property.ShortText({ displayName: 'Item Code', required: false }),
        TaxType: Property.ShortText({ displayName: 'Tax Type', required: false }),
        DiscountRate: Property.Number({ displayName: 'Discount', description: 'Percent.', required: false }),
      },
    }),
  },
  propertyGroups: [
    {
      key: 'customer',
      display: 'section',
      label: 'Customer',
      icon: 'user',
      props: ['tenant_id', 'contact_id', 'currency_code', 'branding_theme_id'],
    },
    {
      key: 'schedule',
      display: 'section',
      label: 'Schedule',
      icon: 'calendar',
      props: ['schedule_period', 'schedule_unit', 'due_date', 'due_date_type', 'start_date', 'end_date'],
    },
    {
      key: 'invoice',
      display: 'section',
      label: 'Invoice',
      icon: 'file',
      props: ['status', 'reference', 'line_amount_types', 'line_items'],
    },
    {
      key: 'sending',
      display: 'section',
      label: 'Sending',
      icon: 'send',
      props: ['approved_for_sending', 'send_copy', 'mark_as_sent', 'include_pdf'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      contact_id,
      schedule_period,
      schedule_unit,
      due_date,
      due_date_type,
      start_date,
      end_date,
      line_amount_types,
      currency_code,
      status,
      reference,
      branding_theme_id,
      approved_for_sending,
      send_copy,
      mark_as_sent,
      include_pdf,
      line_items,
    } = context.propsValue as any;

    const url = 'https://api.xero.com/api.xro/2.0/RepeatingInvoices';

    if (
      schedule_unit === 'WEEKLY' &&
      !['DAYSAFTERBILLDATE', 'OFFOLLOWINGMONTH'].includes(due_date_type)
    ) {
      throw new Error(
        'For weekly schedules, Due Date Type must be DAYSAFTERBILLDATE or OFFOLLOWINGMONTH.'
      );
    }
    if (
      schedule_unit === 'MONTHLY' &&
      !['OFCURRENTMONTH', 'OFFOLLOWINGMONTH'].includes(due_date_type)
    ) {
      throw new Error(
        'For monthly schedules, Due Date Type must be OFCURRENTMONTH or OFFOLLOWINGMONTH.'
      );
    }

    const payload = {
      RepeatingInvoices: [
        {
          Type: 'ACCREC',
          Contact: { ContactID: contact_id },
          Schedule: {
            Period: schedule_period,
            Unit: schedule_unit,
            DueDate: due_date,
            DueDateType: due_date_type,
            StartDate: start_date,
            ...(end_date ? { EndDate: end_date } : {}),
          },
          LineItems: line_items,
          LineAmountTypes: line_amount_types,
          CurrencyCode: currency_code,
          Status: status,
          ...(reference ? { Reference: reference } : {}),
          ...(branding_theme_id ? { BrandingThemeID: branding_theme_id } : {}),
          ...(approved_for_sending ? { ApprovedForSending: true } : {}),
          ...(send_copy ? { SendCopy: true } : {}),
          ...(mark_as_sent ? { MarkAsSent: true } : {}),
          ...(include_pdf ? { IncludePDF: true } : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url,
      body: payload,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
      },
      headers: { 'Xero-Tenant-Id': tenant_id },
    };

    const result = await httpClient.sendRequest(request);
    if (result.status === 200) {
      return result.body;
    }
    return result;
  },
});

function halfWidth<T extends object>({ prop }: { prop: T }): T & { width: 'half' } {
  return { ...prop, width: 'half' };
}
