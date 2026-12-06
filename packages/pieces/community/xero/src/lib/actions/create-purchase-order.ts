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

export const xeroCreatePurchaseOrder = createAction({
  auth: xeroAuth,
  name: 'xero_create_purchase_order',
  classification: 'WRITE',
  displayName: 'Create Purchase Order',
  description: 'Creates a new purchase order for a contact.',
  audience: 'human',
  aiMetadata: {
    description:
      'Create a new Xero purchase order for a supplier contact, with at least one line item (Description required) and optional delivery, reference, and status details. Pick this to raise a new order to a supplier; to change an existing one use Update Purchase Order. Not idempotent: each call creates another purchase order.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.purchaseOrderEnvelope,
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_dropdown(true),
    line_item: Property.Object({
      displayName: 'Line Item',
      description: 'One line as key/value pairs: Description, Quantity, UnitAmount, AccountCode.',
      required: true,
      defaultValue: {
        Description: 'Item',
      },
    }),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'Order date, YYYY-MM-DD.',
      placeholder: '2026-01-31',
      width: 'half',
      required: false,
    }),
    delivery_date: Property.ShortText({
      displayName: 'Delivery Date',
      description: 'Delivery date, YYYY-MM-DD.',
      placeholder: '2026-02-14',
      width: 'half',
      required: false,
    }),
    line_amount_types: Property.StaticDropdown({
      displayName: 'Line Amount Types',
      description: 'Whether unit amounts include tax.',
      required: false,
      options: {
        options: [
          { label: 'Tax Exclusive', value: 'Exclusive' },
          { label: 'Tax Inclusive', value: 'Inclusive' },
          { label: 'No Tax', value: 'NoTax' },
        ],
      },
    }),
    purchase_order_number: Property.ShortText({
      displayName: 'Order Number',
      width: 'half',
      required: false,
    }),
    reference: Property.ShortText({
      displayName: 'Reference',
      width: 'half',
      required: false,
    }),
    branding_theme_id: props.branding_theme_id(false),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Draft unless you pick another status.',
      required: false,
      options: {
        options: [
          { label: 'Draft', value: 'DRAFT' },
          { label: 'Submitted', value: 'SUBMITTED' },
          { label: 'Authorised', value: 'AUTHORISED' },
          { label: 'Billed', value: 'BILLED' },
          { label: 'Deleted', value: 'DELETED' },
        ],
      },
      defaultValue: 'DRAFT',
    }),
    delivery_address: Property.LongText({
      displayName: 'Delivery Address',
      required: false,
    }),
    attention_to: Property.ShortText({
      displayName: 'Attention To',
      width: 'half',
      required: false,
    }),
    telephone: Property.ShortText({
      displayName: 'Telephone',
      placeholder: '+1 555 0100',
      width: 'half',
      required: false,
    }),
    delivery_instructions: Property.LongText({
      displayName: 'Delivery Instructions',
      required: false,
    }),
    expected_arrival_date: Property.ShortText({
      displayName: 'Expected Arrival Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-02-14',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'order',
      display: 'section',
      label: 'Order',
      icon: 'file',
      props: ['tenant_id', 'contact_id', 'purchase_order_number', 'reference', 'date', 'delivery_date', 'status', 'branding_theme_id'],
    },
    {
      key: 'line',
      display: 'section',
      label: 'Line Item',
      icon: 'tag',
      props: ['line_item', 'line_amount_types'],
    },
    {
      key: 'delivery',
      display: 'section',
      label: 'Delivery',
      icon: 'location',
      props: ['delivery_address', 'attention_to', 'telephone', 'delivery_instructions', 'expected_arrival_date'],
    },
  ],
  async run(context) {
    const {
      tenant_id,
      contact_id,
      line_item,
      date,
      delivery_date,
      line_amount_types,
      purchase_order_number,
      reference,
      branding_theme_id,
      status,
      delivery_address,
      attention_to,
      telephone,
      delivery_instructions,
      expected_arrival_date,
    } = context.propsValue;

    const url = 'https://api.xero.com/api.xro/2.0/PurchaseOrders';

    const payload: Record<string, unknown> = {
      PurchaseOrders: [
        {
          Contact: { ContactID: contact_id },
          LineItems: [line_item],
          ...(date ? { Date: date } : {}),
          ...(delivery_date ? { DeliveryDate: delivery_date } : {}),
          ...(line_amount_types ? { LineAmountTypes: line_amount_types } : {}),
          ...(purchase_order_number ? { PurchaseOrderNumber: purchase_order_number } : {}),
          ...(reference ? { Reference: reference } : {}),
          ...(branding_theme_id ? { BrandingThemeID: branding_theme_id } : {}),
          ...(status ? { Status: status } : {}),
          ...(delivery_address ? { DeliveryAddress: delivery_address } : {}),
          ...(attention_to ? { AttentionTo: attention_to } : {}),
          ...(telephone ? { Telephone: telephone } : {}),
          ...(delivery_instructions ? { DeliveryInstructions: delivery_instructions } : {}),
          ...(expected_arrival_date ? { ExpectedArrivalDate: expected_arrival_date } : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url,
      body: payload,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: context.auth.access_token,
      },
      headers: {
        'Xero-Tenant-Id': tenant_id,
      },
    };

    const result = await httpClient.sendRequest(request);
    if (result.status === 200) {
      return result.body;
    }
    return result;
  },
});


