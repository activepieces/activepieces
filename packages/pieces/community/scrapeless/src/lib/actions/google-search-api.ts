import { createAction, Property } from '@activepieces/pieces-framework';
import { scrapelessApiAuth } from '../auth';
import { createScrapelessClient } from '../services/scrapeless-api-client';

export const googleSearchApi = createAction({
  auth: scrapelessApiAuth,
  name: 'google_search_api',
  classification: 'SEARCH',
  displayName: 'Google Search',
  description: 'Get Google search results for a query.',
  audience: 'both',
  aiMetadata: { description: 'Runs a Google web search through Scrapeless and returns the structured results (organic listings, etc.) for a given query. Choose this to programmatically fetch live Google search results when you need ranked web matches rather than scraping a specific page; supports Google advanced operators (site:, inurl:, intitle:) inside the query and optional language/country localization. Read-only and idempotent: the same query returns the same results with no side effects.', idempotent: true },

  props: {
    q: Property.ShortText({
      displayName: 'Search Query',
      description: 'Works like the Google search box, including site: and intitle:.',
      placeholder: 'coffee site:example.com',
      defaultValue: 'coffee',
      required: true,
    }),
    hl: Property.ShortText({
      displayName: 'Language',
      description: 'Two-letter language code, such as en or fr.',
      placeholder: 'en',
      defaultValue: 'en',
      required: false,
    }),
    gl: Property.ShortText({
      displayName: 'Country',
      description: 'Two-letter country code, such as us or fr.',
      placeholder: 'us',
      defaultValue: 'us',
      required: false,
    }),
  },

  async run({ propsValue, auth }) {
    try {
      const client = createScrapelessClient(auth.secret_text);

      const input = {
        q: propsValue.q,
        hl: propsValue.hl,
        gl: propsValue.gl,
      }

      const response = await client.deepserp.createTask({
        actor: 'scraper.google.search',
        input,
      });

      if (response.status === 200) {
        return {
          success: true,
          data: response.data || null,
        }
      }

      while (true) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const result = await client.deepserp.getTaskResult(response.data.taskId);

        if (result.status === 200) {
          return {
            success: true,
            data: result.data || null,
          }
        }
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

      return {
        success: false,
        error: errorMessage,
        error_type: error instanceof Error ? error.constructor.name : 'UnknownError',
        timestamp: new Date().toISOString(),
      };
    }
  },
});
