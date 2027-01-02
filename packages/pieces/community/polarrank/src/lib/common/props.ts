import { Property } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from './client';

export const polarRankProps = {
  site: Property.Dropdown({
    auth: polarRankAuth,
    displayName: 'Site',
    description: 'The Polar Rank site to work with.',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Polar Rank account first',
        };
      }
      const sites = await polarRankApi.listSites({ apiKey: auth.secret_text });
      if (sites.length === 0) {
        return {
          disabled: true,
          options: [],
          placeholder: 'No sites yet. Add one at https://polarrank.ai/app',
        };
      }
      return {
        disabled: false,
        options: sites.map((site) => ({
          label: `${site.name} (${site.url})`,
          value: site.id,
        })),
      };
    },
  }),
  articleId: Property.ShortText({
    displayName: 'Article ID',
    description:
      'The article ID. Map it from the output of "Write an Article", "List Articles" or the "New Published Article" trigger.',
    required: true,
  }),
};
