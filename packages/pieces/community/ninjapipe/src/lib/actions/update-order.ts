import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const updateOrder = createAction({
  auth: ninjapipeAuth,
  name: 'update_order',
  classification: 'WRITE',
  displayName: 'Update Order',
  description: 'Updates an order. Fields left blank keep their value; use Clear Fields to empty them.',
  audience: 'both',
  aiMetadata: {
    description: 'Update a NinjaPipe order by ID. Only filled fields change and Clear Fields empties fields. Re-running with the same input gives the same result.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.order,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Order to Update', icon: 'file', props: ['orderId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['updateInfo', 'orderNumber', 'totalAmount', 'status', 'paymentStatus', 'priority', 'notes'] },
    { key: 'customer', display: 'section', label: 'Customer', icon: 'user', props: ['customerName', 'customerEmail', 'customerCompany', 'contactId'] },
    { key: 'delivery', display: 'section', label: 'Dates and Delivery', icon: 'calendar', props: ['orderDate', 'deliveryDate', 'trackingNumber'] },
  ],
  props: {
    orderId: ninjapipeProps.orderRequired(),
    updateInfo: ninjapipeProps.updateInfo(),
    customerName: Property.ShortText({ displayName: 'Customer Name', required: false }),
    customerEmail: Property.ShortText({ displayName: 'Customer Email', required: false, placeholder: 'jane@example.com' }),
    customerCompany: Property.ShortText({ displayName: 'Customer Company', required: false }),
    contactId: ninjapipeProps.contactOptional({ description: 'Links the order to a contact. Type to search.' }),
    orderNumber: Property.ShortText({ displayName: 'Order Number', required: false, width: 'half' }),
    totalAmount: Property.Number({ displayName: 'Total Amount', required: false, width: 'half' }),
    status: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Processing', 'Shipped', 'Delivered', 'Cancelled'], width: 'half' }),
    paymentStatus: ninjapipeProps.staticDropdown({ displayName: 'Payment Status', values: ['Pending', 'Paid', 'Refunded', 'Failed'], width: 'half' }),
    priority: ninjapipeProps.staticDropdown({ displayName: 'Priority', values: ['High', 'Medium', 'Low'] }),
    notes: Property.LongText({ displayName: 'Notes', required: false }),
    orderDate: Property.DateTime({ displayName: 'Order Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false, width: 'half' }),
    deliveryDate: Property.DateTime({ displayName: 'Delivery Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false, width: 'half' }),
    trackingNumber: Property.ShortText({ displayName: 'Tracking Number', required: false }),
    clearFields: ninjapipeProps.clearFields({ fields: { customer_email: 'Customer Email', customer_company: 'Customer Company', contact_id: 'Contact', order_number: 'Order Number', order_date: 'Order Date', delivery_date: 'Delivery Date', tracking_number: 'Tracking Number', notes: 'Notes' } }),
  },
  async run(context) {
    const auth = ninjapipeClient.readAuth(context.auth);
    const p = context.propsValue;
    const path = `/orders/${ninjapipeClient.pathId({ value: p.orderId, field: 'Order' })}`;
    const changes = ninjapipeFields.compact({
      customer_name: p.customerName,
      customer_email: p.customerEmail,
      customer_company: p.customerCompany,
      contact_id: p.contactId,
      order_number: p.orderNumber,
      total_amount: ninjapipeFields.toNumber({ value: p.totalAmount, field: 'Total Amount' }),
      status: p.status,
      payment_status: p.paymentStatus,
      order_date: ninjapipeFields.toDateOnly({ value: p.orderDate, field: 'Order Date' }),
      delivery_date: ninjapipeFields.toDateOnly({ value: p.deliveryDate, field: 'Delivery Date' }),
      priority: p.priority,
      tracking_number: p.trackingNumber,
      notes: p.notes,
    });
    const body = ninjapipeFields.requireChanges({ body: ninjapipeFields.withClears({ body: changes, clear: p.clearFields }), what: 'order' });
    return ninjapipeClient.sendRecord({ auth, method: HttpMethod.PUT, path, body, operation: 'update order' });
  },
});
