import { createAction, Property } from '@activepieces/pieces-framework';
import { instantlyAiAuth } from '../auth';
import { makeRequest } from '../common/client';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { campaignId, listId } from '../common/props';

export const searchLeadsAction = createAction({
  auth: instantlyAiAuth,
  name: 'search_leads',
  classification: 'SEARCH',
  displayName: 'Search Leads',
  description: 'Finds leads by name or email.',
  audience: 'both',
  aiMetadata: { description: 'Searches leads in Instantly by a query string (first name, last name, or email), optionally scoped to a specific campaign and/or lead list, and returns all matches across pages. Use to find a lead and its ID before adding it to a campaign or other lead operations. The search term is required. Read-only and idempotent.', idempotent: true },
  props: {
    search: Property.ShortText({
      displayName: 'Search',
      description: 'Matches first name, last name or email.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    campaign_id: campaignId({
      required: false,
      description: 'Only search leads in this campaign.',
    }),
    list_id: listId({
      required: false,
      description: 'Only search leads in this list.',
    }),
  },
  async run(context) {
    const {search,campaign_id,list_id} = context.propsValue;

    const result = [];
    
        let startingAfter: string | undefined = undefined;
        let hasMore = true;
    
        do {
          const body:Record<string,any> = {
            limit: '100',
            search,
          };

          if(campaign_id) body['campaign'] = campaign_id;
          if(list_id) body['list_id'] = list_id;
          if (startingAfter) body['starting_after'] = startingAfter;
    
          const response = (await makeRequest({
            endpoint: 'leads/list',
            method: HttpMethod.POST,
            apiKey:context.auth,
            body,
          })) as { next_starting_after?: string; items: Record<string, any>[] };
    
          const items = response.items || [];
          result.push(...items);
    
          startingAfter = response.next_starting_after;
          hasMore = !!startingAfter && items.length > 0;
        } while (hasMore);
    
        return {
          found: result.length > 0,
          result,
        };
  },
});
