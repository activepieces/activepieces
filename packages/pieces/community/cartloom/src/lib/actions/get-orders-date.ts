import { Property, createAction } from '@activepieces/pieces-framework';
import { getOrdersByDate } from '../api';
import { cartloomAuth } from '../auth';

export const getOrderDateAction = createAction({
  name: 'get_orders_by_date',
  classification: 'SEARCH',
  auth: cartloomAuth,
  displayName: 'Get Orders by Date',
  description: 'Get a list of orders from Cartloom within a date range',
  audience: 'both',
  aiMetadata: { description: 'Lists all Cartloom orders placed within a date range. Use to retrieve orders for a period when you do not have specific invoice IDs; to narrow results to one customer, use Get Orders by Email instead. Requires a start date; the end date defaults to today. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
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
  },
  async run(context) {
    return await getOrdersByDate(context.auth.props, {
      start_date: context.propsValue.start.split('T')[0],
      end_date:
        context.propsValue.end?.split('T')[0] ||
        new Date().toISOString().split('T')[0],
    });
  },
});
