import { escapeCriteriaValue } from '../common/helpers';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { biginApiService } from '../common/request';

export const searchContactRecord = createAction({
  auth: biginAuth,
  name: 'searchContactRecord',
  classification: 'SEARCH',
  displayName: 'Search Contact Record',
  description: 'Searches contacts by name, email, phone or word',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyContactSearch,
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'filter', props: ['mode', 'searchTerm'] },
  ],
  aiMetadata: { description: 'Searches contact (person) records in Bigin CRM and returns matches. The search mode selects what the term is matched against: Criteria (name/email/mobile with equals or starts-with), a dedicated Email lookup, a dedicated Phone lookup, or a free-text Word search. Use to find a person by name, email, or phone before referencing or updating them. Idempotent: read-only, repeating the search returns the same matches.', idempotent: true },
  props: {
    mode: Property.StaticDropdown({
      displayName: 'Search Mode',
      description: 'Contact Info checks name, email and mobile',
      required: true,
      display: 'cards',
      defaultValue: 'criteria',
      options: {
        options: [
          { label: 'Contact Info', value: 'criteria', description: 'Starts with' },
          { label: 'Email', value: 'email', description: 'Any email field' },
          { label: 'Phone', value: 'phone', description: 'Any phone field' },
          { label: 'Word', value: 'word', description: 'Any field' },
        ],
      },
    }),
    searchTerm: Property.ShortText({
      displayName: 'Search Term',
      description: 'Must fit the search mode above',
      placeholder: 'jane@example.com',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const { searchTerm, mode } = propsValue;

    const { access_token, data } = auth;
    const api_domain = data['api_domain'];

    let queryKey = 'criteria';
    let queryValue = '';
    if (mode === 'email') {
      queryKey = 'email';
      queryValue = searchTerm;
    } else if (mode === 'phone') {
      queryKey = 'phone';
      queryValue = searchTerm;
    } else if (mode === 'word') {
      queryKey = 'word';
      queryValue = searchTerm;
    } else {
      queryValue = ['First_Name', 'Last_Name', 'Email', 'Mobile']
        .flatMap((key) => [
          `${key}:equals:${escapeCriteriaValue(searchTerm)}`,
          `${key}:starts_with:${escapeCriteriaValue(searchTerm)}`,
        ])
        .map((condition) => `(${condition})`)
        .join('OR');
    }

    
      const response = await biginApiService.searchRecords(
        access_token,
        api_domain,
        'Contacts',
        {
          key: queryKey,
          value: queryValue,
        }
      );

      return {
        message: 'Contact record search completed successfully',
        data: response.data ?? [],
      };
    
  },
});
