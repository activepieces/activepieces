import { escapeCriteriaValue } from '../common/helpers';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { biginApiService } from '../common/request';

export const searchPipelineRecord = createAction({
  auth: biginAuth,
  name: 'searchPipelineRecord',
  classification: 'SEARCH',
  displayName: 'Search Pipeline Record',
  description: 'Searches deals by name, or by a word in any field',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyDealSearch,
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['mode', 'dealName'] },
  ],
  aiMetadata: { description: 'Searches pipeline records (deals) in Bigin CRM and returns matches. Choose between Criteria mode (matches the Deal Name with equals or starts-with) and Word mode (a free-text word search across the module). Use to find a deal by name before referencing or updating it. Idempotent: read-only, repeating the search returns the same matches.', idempotent: true },
  props: {
    mode: Property.StaticDropdown({
      displayName: 'Search Mode',
      required: true,
      display: 'cards',
      defaultValue: 'criteria',
      options: {
        options: [
          { label: 'Name', value: 'criteria', description: 'Starts with' },
          { label: 'Word', value: 'word', description: 'Any field' },
        ],
      },
    }),
    dealName: Property.ShortText({
      displayName: 'Search Term',
      description: 'Deal name, or a word from any field',
      placeholder: 'Website redesign',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const { dealName, mode } = propsValue;

    const { access_token, data } = auth;
    const api_domain = data['api_domain'];

    
      const response = await biginApiService.searchRecords(
        access_token,
        api_domain,
        'Pipelines',
        mode === 'word' ? { key: 'word', value: dealName } : { key: 'criteria', value: `(Deal_Name:equals:${escapeCriteriaValue(dealName)})OR(Deal_Name:starts_with:${escapeCriteriaValue(dealName)})` }
      );

      return {
        message: 'Pipeline record search completed successfully',
        data: response.data ?? [],
      };
    
  },
});
