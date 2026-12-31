import { escapeCriteriaValue } from '../common/helpers';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { biginApiService } from '../common/request';

export const searchProductRecord = createAction({
  auth: biginAuth,
  name: 'searchProductRecord',
  classification: 'SEARCH',
  displayName: 'Search Product Record',
  description: 'Searches products by name or code, or by a word in any field',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyProductSearch,
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['mode', 'searchTerm'] },
  ],
  aiMetadata: { description: 'Searches product records in Bigin CRM and returns matches. Choose between Criteria mode (matches Product Name or Product Code with equals or starts-with) and Word mode (a free-text word search across the module). Use to find a product by name or code before associating it with a deal. Idempotent: read-only, repeating the search returns the same matches.', idempotent: true },
  props: {
    mode: Property.StaticDropdown({
      displayName: 'Search Mode',
      required: true,
      display: 'cards',
      defaultValue: 'criteria',
      options: {
        options: [
          { label: 'Name or Code', value: 'criteria', description: 'Starts with' },
          { label: 'Word', value: 'word', description: 'Any field' },
        ],
      },
    }),
    searchTerm: Property.ShortText({
      displayName: 'Search Term',
      description: 'Product name or code, or a word from any field',
      placeholder: 'Annual plan',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const { searchTerm, mode } = propsValue;

    const { access_token, data } = auth;
    const api_domain = data['api_domain'];

    const criteriaValue = ['Product_Name', 'Product_Code']
      .flatMap((key) => [
        `${key}:equals:${escapeCriteriaValue(searchTerm)}`,
        `${key}:starts_with:${escapeCriteriaValue(searchTerm)}`,
      ])
      .map((condition) => `(${condition})`)
      .join('OR');

    
      const response = await biginApiService.searchRecords(
        access_token,
        api_domain,
        'Products',
        mode === 'word' ? { key: 'word', value: searchTerm } : { key: 'criteria', value: criteriaValue }
      );

      return {
        message: 'Product record search completed successfully',
        data: response.data ?? [],
      };
    
  },
});
