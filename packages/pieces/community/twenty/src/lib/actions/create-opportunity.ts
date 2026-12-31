import { createAction, Property } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { createOpportunityOutputSchema } from '../output-schemas';

export const createOpportunityAction = createAction({
  auth: twentyAuth,
  name: 'create_opportunity',
  outputSchema: createOpportunityOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Opportunity',
  description: 'Creates a new opportunity (deal) in Twenty CRM.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new opportunity (sales deal) in Twenty CRM. Use when registering a deal to track; only the opportunity name is required, with optional stage, amount, currency, close date, and a company ID to link it to an existing company. Not idempotent: each call inserts a new deal, so repeated calls create duplicates.', idempotent: false },
  props: {
    name: Property.ShortText({
      displayName: 'Opportunity Name',
      placeholder: 'Acme annual plan',
      required: true,
    }),
    stage: Property.StaticDropdown({
      displayName: 'Stage',
      description: 'Pick a stage that exists in your Twenty workspace. Empty means New.',
      required: false,
      options: {
        options: [
          { label: 'New', value: 'NEW' },
          { label: 'Screening', value: 'SCREENING' },
          { label: 'Meeting', value: 'MEETING' },
          { label: 'Proposal', value: 'PROPOSAL' },
          { label: 'Customer', value: 'CUSTOMER' },
          { label: 'Incoming', value: 'INCOMING' },
          { label: 'Qualifying', value: 'QUALIFYING' },
          { label: 'Won', value: 'WON' },
          { label: 'Lost', value: 'LOST' },
        ],
      },
    }),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'In the main currency unit, e.g. 99.50. Not in cents.',
      width: 'half',
      required: false,
    }),
    currency: Property.ShortText({
      displayName: 'Currency Code',
      description: 'Three-letter code. Only used with an Amount.',
      placeholder: 'USD',
      width: 'half',
      required: false,
      defaultValue: 'USD',
    }),
    closeDate: Property.ShortText({
      displayName: 'Close Date',
      description: 'The day you expect to close the deal.',
      placeholder: '2027-06-30',
      required: false,
    }),
    companyId: Property.ShortText({
      displayName: 'Company ID',
      description: 'From Find Company or the New Company trigger.',
      placeholder: '3f0c2a9e-5b1d-4c7a-9e21-8d4f6b2c1a70',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'opportunity',
      display: 'section',
      label: 'Opportunity',
      icon: 'tag',
      props: ['name', 'stage', 'companyId'],
    },
    {
      key: 'value',
      display: 'section',
      label: 'Value and timing',
      icon: 'calendar',
      props: ['amount', 'currency', 'closeDate'],
    },
  ],
  async run(context) {
    const { name, stage, amount, currency, closeDate, companyId } = context.propsValue;

    return await twentyApi.createOpportunity({
      auth: context.auth,
      name,
      stage,
      amount,
      currency,
      closeDate,
      companyId,
    });
  },
});
