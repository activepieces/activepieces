import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroUpdatePurchaseOrder = createAction({
  auth: xeroAuth,
  name: 'xero_update_purchase_order',
  classification: 'WRITE',
  displayName: 'Update Purchase Order',
  description: 'Updates details of an existing purchase order.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update an existing Xero purchase order identified by its ID, changing fields such as status, delivery address/instructions, attention-to, telephone, or expected arrival date. Idempotent on a fixed purchase-order ID. To raise a new order use Create Purchase Order instead.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.purchaseOrderEnvelope,
  propertyGroups: [
    { key: 'order', display: 'section', label: 'Purchase Order', icon: 'file', props: ['tenant_id', 'purchase_order_id'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['info', 'status', 'sent_to_contact'] },
    {
      key: 'delivery',
      display: 'section',
      label: 'Delivery',
      icon: 'location',
      props: ['delivery_address', 'attention_to', 'telephone', 'delivery_instructions', 'expected_arrival_date'],
    },
  ],
  props: {
    tenant_id: props.tenant_id,
    purchase_order_id: props.purchase_order_id(true),
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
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
    }),
    sent_to_contact: Property.Checkbox({
      displayName: 'Mark as Sent to Contact',
      description: 'Marks it as sent. Leave off to keep its current sent state.',
      required: false,
      defaultValue: false,
    }),
    delivery_address: Property.LongText({
      displayName: 'Delivery Address',
      required: false,
    }),
    attention_to: Property.ShortText({
      displayName: 'Attention To',
      required: false,
      width: 'half',
    }),
    telephone: Property.ShortText({
      displayName: 'Telephone',
      required: false,
      width: 'half',
    }),
    delivery_instructions: Property.LongText({
      displayName: 'Delivery Instructions',
      required: false,
    }),
    expected_arrival_date: Property.ShortText({
      displayName: 'Expected Arrival Date',
      description: 'Format YYYY-MM-DD.',
      placeholder: '2026-01-31',
      required: false,
    }),
  },
  async run(context) {
    const {
      tenant_id,
      purchase_order_id,
      status,
      sent_to_contact,
      delivery_address,
      attention_to,
      telephone,
      delivery_instructions,
      expected_arrival_date,
    } = context.propsValue;

    const baseUrl = 'https://api.xero.com/api.xro/2.0/PurchaseOrders';
    const url = `${baseUrl}/${purchase_order_id}`;

    const body: Record<string, unknown> = {
      PurchaseOrders: [
        {
          PurchaseOrderID: purchase_order_id,
          ...(status ? { Status: status } : {}),
          ...(sent_to_contact === true ? { SentToContact: true } : {}),
          ...(delivery_address ? { DeliveryAddress: delivery_address } : {}),
          ...(attention_to ? { AttentionTo: attention_to } : {}),
          ...(telephone ? { Telephone: telephone } : {}),
          ...(delivery_instructions
            ? { DeliveryInstructions: delivery_instructions }
            : {}),
          ...(expected_arrival_date
            ? { ExpectedArrivalDate: expected_arrival_date }
            : {}),
        },
      ],
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url,
      body,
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


