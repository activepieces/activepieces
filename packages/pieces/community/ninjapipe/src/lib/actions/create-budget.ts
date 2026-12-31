import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const createBudget = createAction({
  auth: ninjapipeAuth,
  name: 'create_budget',
  classification: 'WRITE',
  displayName: 'Create Budget',
  description: 'Creates a budget.',
  audience: 'both',
  aiMetadata: {
    description: 'Create a NinjaPipe budget. Required: name, allocated, category, period, and a start_date (end date derived from the period) or an end_date. Not idempotent: each call creates another budget.',
    idempotent: false,
  },
  outputSchema: ninjapipeSchemas.budget,
  propertyGroups: [
    { key: 'budget', display: 'section', label: 'Budget', icon: 'tag', props: ['name', 'allocated', 'currency', 'description'] },
    { key: 'cycle', display: 'section', label: 'Category and Period', icon: 'sliders', props: ['category', 'period', 'status'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['datesInfo', 'startDate', 'endDate'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name', required: true }),
    allocated: Property.Number({ displayName: 'Allocated Amount', required: true, width: 'half' }),
    currency: Property.ShortText({ displayName: 'Currency', required: false, description: 'Three-letter currency code.', placeholder: 'EUR', width: 'half' }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    category: Property.StaticDropdown({
      displayName: 'Category',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Marketing', value: 'Marketing', icon: 'send' },
          { label: 'Sales', value: 'Sales', icon: 'users' },
          { label: 'Product', value: 'Product', icon: 'tag' },
          { label: 'Operations', value: 'Operations', icon: 'sliders' },
        ],
      },
    }),
    period: Property.StaticDropdown({
      displayName: 'Period',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Monthly', value: 'Monthly', icon: 'calendar' },
          { label: 'Quarterly', value: 'Quarterly', icon: 'calendar' },
          { label: 'Yearly', value: 'Yearly', icon: 'calendar' },
        ],
      },
    }),
    status: ninjapipeProps.staticDropdown({ displayName: 'Status', values: ['Active', 'Inactive', 'Completed'] }),
    datesInfo: Property.MarkDown({
      value: 'Fill in a Start Date or an End Date. With a Start Date, the end date follows from the period.',
      variant: MarkdownVariant.INFO,
    }),
    startDate: Property.DateTime({ displayName: 'Start Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false, width: 'half' }),
    endDate: Property.DateTime({ displayName: 'End Date', description: 'Only the date is used, in UTC.', placeholder: '2026-12-31', required: false, width: 'half' }),
  },
  async run(context) {
    const p = context.propsValue;
    if (ninjapipeFields.isBlank(p.startDate) && ninjapipeFields.isBlank(p.endDate)) {
      throw new Error('Give a Start Date (the end date is derived from the period) or an End Date.');
    }
    const body = ninjapipeFields.compact({
      name: p.name,
      allocated: ninjapipeFields.toNumber({ value: p.allocated, field: 'Allocated Amount' }),
      description: p.description,
      category: p.category,
      period: p.period,
      currency: p.currency,
      status: p.status,
      start_date: ninjapipeFields.toDateOnly({ value: p.startDate, field: 'Start Date' }),
      end_date: ninjapipeFields.toDateOnly({ value: p.endDate, field: 'End Date' }),
    });
    return ninjapipeClient.sendRecord({
      auth: ninjapipeClient.readAuth(context.auth),
      method: HttpMethod.POST,
      path: '/budgets',
      body,
      operation: 'create budget',
    });
  },
});
