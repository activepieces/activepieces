import { escapeCriteriaValue } from '../common/helpers';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { biginApiService } from '../common/request';

export const searchCompanyRecord = createAction({
  auth: biginAuth,
  name: 'searchCompanyRecord',
  classification: 'SEARCH',
  displayName: 'Search Company Record',
  description: 'Searches companies by name, or by a word in any field',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyCompanySearch,
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['mode', 'companyName'] },
  ],
  aiMetadata: { description: 'Searches company (account) records in Bigin CRM and returns matches. Choose between Criteria mode (matches the Account Name with equals or starts-with) and Word mode (a free-text word search across the module). Use to find a company by name before referencing or updating it. Idempotent: read-only, repeating the search returns the same matches.', idempotent: true },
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
    companyName: Property.ShortText({
      displayName: 'Search Term',
      description: 'Company name, or a word from any field',
      placeholder: 'Acme',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const { companyName, mode } = propsValue;

    const { access_token, data } = auth;
    const api_domain = data['api_domain'];

    
      const response = await biginApiService.searchRecords(
        access_token,
        api_domain,
        'Accounts',
        mode === 'word'
          ? { key: 'word', value: companyName }
          : {
              key: 'criteria',
              value: `(Account_Name:equals:${escapeCriteriaValue(companyName)})OR(Account_Name:starts_with:${escapeCriteriaValue(companyName)})`,
            }
      );

      return {
        message: 'Company record search completed successfully',
        data: response.data ?? [],
      };
    
  },
});
