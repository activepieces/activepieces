import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { freshsalesProps } from '../common/props';
import { freshsalesRecords } from '../common/records';
import { dealOutputSchema } from '../output-schemas';

export const createDeal = createAction({
  auth: freshsalesAuth,
  name: 'create_deal',
  displayName: 'Create Deal',
  description: 'Create a new deal',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a new Freshsales deal and returns it with its ID. Name and Amount are required; pipeline, stage, owner and currency take IDs (see List Pipelines and Stages, List Users). Not idempotent: each call creates a new deal.',
    idempotent: false,
  },
  outputSchema: dealOutputSchema,
  propertyGroups: [
    {
      key: 'deal',
      label: 'Deal',
      icon: 'tag',
      display: 'section',
      props: ['name', 'amount', 'currency_id', 'sales_account_id'],
    },
    {
      key: 'pipeline',
      label: 'Pipeline',
      icon: 'filter',
      display: 'section',
      props: ['deal_pipeline_id', 'deal_stage_id', 'probability', 'expected_close'],
    },
    {
      key: 'details',
      label: 'Details',
      icon: 'file',
      display: 'section',
      props: ['deal_type_id', 'lead_source_id', 'owner_id', 'territory_id'],
    },
  ],
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      placeholder: 'Acme renewal 2026',
      required: true,
    }),
    amount: Property.Number({
      displayName: 'Amount',
      description: 'Plain number, without a currency sign',
      required: true,
    }),
    sales_account_id: Property.ShortText({
      displayName: 'Account ID',
      description: 'Account this deal belongs to. Use its account ID',
      placeholder: '16000123456',
      required: false,
    }),
    currency_id: freshsalesProps.currency({
      description: 'Leave empty to use the account currency',
    }),
    deal_pipeline_id: freshsalesProps.dealPipeline(),
    deal_stage_id: freshsalesProps.dealStage(),
    deal_type_id: freshsalesProps.dealType(),
    owner_id: freshsalesProps.owner({ required: false }),
    territory_id: freshsalesProps.territory(),
    lead_source_id: freshsalesProps.leadSource(),
    expected_close: Property.DateTime({
      displayName: 'Expected Close',
      description: 'Day you expect to close the deal, read in UTC',
      required: false,
    }),
    probability: Property.Number({
      displayName: 'Probability',
      description: 'Chance of winning, from 0 to 100 percent',
      required: false,
    }),
    custom_fields: freshsalesProps.customFields(),
  },
  async run(context) {
    const deal = freshsalesRecords.buildDealBody({
      name: context.propsValue.name,
      amount: context.propsValue.amount,
      sales_account_id: context.propsValue.sales_account_id,
      currency_id: context.propsValue.currency_id,
      deal_pipeline_id: context.propsValue.deal_pipeline_id,
      deal_stage_id: context.propsValue.deal_stage_id,
      deal_type_id: context.propsValue.deal_type_id,
      owner_id: context.propsValue.owner_id,
      territory_id: context.propsValue.territory_id,
      lead_source_id: context.propsValue.lead_source_id,
      expected_close: context.propsValue.expected_close,
      probability: context.propsValue.probability,
      custom_fields: context.propsValue.custom_fields,
    });
    const response = await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/api/deals',
      query: { include: freshsalesRecords.RECORD_INCLUDES.deals },
      body: { deal },
    });
    return freshsalesRecords.shapeDeal(freshsalesClient.unwrap({ body: response, key: 'deal' }));
  },
});
