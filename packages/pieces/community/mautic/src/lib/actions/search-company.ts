import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { mauticAuth } from '../auth';
import { mauticApi } from '../common/api';
import { mauticProps } from '../common/props';
import { searchMauticCompanyOutputSchema } from '../output-schemas';

export const searchCompanyAction = createAction({
  auth: mauticAuth,
  description: 'Find the one company that matches the field you fill in.',
  audience: 'human',
  aiMetadata: {
    description:
      'Look up a company in Mautic by matching the supplied field values (combined into a search query), returning the first matching company. Use to find a company or resolve its id before updating, or to verify whether an organization already exists before creating one. Read-only and idempotent.',
    idempotent: true,
  },
  displayName: 'Search Company',
  name: 'search_mautic_company',
  outputSchema: searchMauticCompanyOutputSchema,
  classification: 'SEARCH',
  props: {
    info: Property.MarkDown({
      value: 'Fill in one field. The step fails unless exactly one company matches.',
      variant: MarkdownVariant.INFO,
    }),
    fields: mauticProps.companyFields({ required: true }),
  },
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search by', icon: 'filter', props: ['info', 'fields'] },
  ],
  run: async function (context) {
    const response = await mauticApi.searchCompanies({ auth: context.auth, fields: context.propsValue.fields });
    return Object.values(response.companies)[0];
  },
});
