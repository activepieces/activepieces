import { Property, createAction } from '@activepieces/pieces-framework';
import { getOrdersByDate } from '../api';
import { cartloomAuth } from '../auth';

export const getOrderEmailAction = createAction({
  name: 'get_orders_by_email',
  classification: 'SEARCH',
  auth: cartloomAuth,
  displayName: 'Get Orders by Email',
  description: 'Get a list of orders for an email within a date range',
  audience: 'both',
  aiMetadata: { description: "Lists Cartloom orders placed by a specific customer email address within a date range. Use to find a customer's order history; use Get Orders by Date to list all orders regardless of customer. Requires the email and a start date; the end date defaults to today. Read-only and idempotent.", idempotent: true },
  propertyGroups: [
    {
      key: 'customer',
      display: 'section',
      label: 'Customer',
      icon: 'user',
      props: ['email'],
    },
    {
      key: 'dateRange',
      display: 'section',
      label: 'Date Range',
      icon: 'calendar',
      props: ['start', 'end'],
    },
  ],
  props: {
    start: Property.DateTime({
      displayName: 'Start Date',
      description: 'Uses the UTC date. The time is ignored.',
      placeholder: '2026-03-10',
      width: 'half',
      required: true,
    }),
    end: Property.DateTime({
      displayName: 'End Date',
      description: 'Uses the UTC date. Leave empty for today.',
      placeholder: '2026-03-31',
      width: 'half',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The address used on the order.',
      placeholder: 'jane@example.com',
      required: true,
    }),
  },
  async run(context) {
    return await getOrdersByDate(context.auth.props, {
      search_type: 'email',
      keyword: context.propsValue.email,
      start_date: context.propsValue.start.split('T')[0],
      end_date:
        context.propsValue.end?.split('T')[0] ||
        new Date().toISOString().split('T')[0],
    });
  },
});
