import { scrapelessApiAuth } from '../auth';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { googleTrendsDataTypeOptions } from '../constants';
import { createScrapelessClient } from '../services/scrapeless-api-client';

export const googleTrendsApi = createAction({
  auth: scrapelessApiAuth,
  name: 'google_trends_api',
  classification: 'SEARCH',
  displayName: 'Google Trends',
  description: 'Get keyword interest and related searches from Google Trends.',
  audience: 'both',
  aiMetadata: { description: 'Fetches Google Trends data for one or more keywords via Scrapeless, with the data type selecting what to return (e.g. interest over time, compared breakdown by region, related queries). Choose this to analyze keyword popularity or interest trends over a date range. Note that interest_over_time and compared_breakdown_by_region accept up to 5 comma-separated queries while other data types accept only one. Read-only and idempotent with no side effects.', idempotent: true },

  props: {
    q: Property.ShortText({
      displayName: 'Keywords',
      description: 'Separate several keywords with commas.',
      placeholder: 'Mercedes-Benz,BMW X5',
      defaultValue: 'Mercedes-Benz,BMW X5',
      required: true,
    }),
    keywords_info: Property.MarkDown({
      value: 'Interest Over Time and Compared Breakdown by Region take up to 5 keywords. Other data types take 1.',
      variant: MarkdownVariant.INFO,
    }),
    data_type: Property.StaticDropdown({
      displayName: 'Data Type',
      description: 'What to return about the keywords.',
      required: true,
      defaultValue: 'interest_over_time',
      options: {
        options: googleTrendsDataTypeOptions,
      },
    }),
    date: Property.ShortText({
      displayName: 'Time Range',
      description: 'A preset below, or 2024-01-01 2024-06-30.',
      placeholder: 'today 1-m',
      required: true,
      defaultValue: 'today 1-m',
    }),
    date_info: Property.MarkDown({
      value: 'Presets:\n\n- `now 1-H`, `now 4-H`, `now 1-d`, `now 7-d`\n- `today 1-m`, `today 3-m`, `today 12-m`\n- `today 5-y`, `all`',
      variant: MarkdownVariant.BORDERLESS,
    }),
    hl: Property.ShortText({
      displayName: 'Language',
      description: 'Two-letter language code, such as en or fr.',
      placeholder: 'en',
      width: 'half',
      required: false,
      defaultValue: 'en',
    }),
    tz: Property.ShortText({
      displayName: 'Time Zone Offset',
      description: 'Minutes behind UTC, so 420 is UTC-7 and -60 is UTC+1.',
      placeholder: '420',
      width: 'half',
      required: false,
      defaultValue: '420',
    }),
  },
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'text', props: ['q', 'keywords_info', 'data_type'] },
    { key: 'time', display: 'section', label: 'Time and Language', icon: 'calendar', props: ['date', 'date_info', 'hl', 'tz'] },
  ],
  async run({ propsValue, auth }) {
    try {
      const client = createScrapelessClient(auth.secret_text);

      const input = {
        q: propsValue.q,
        data_type: propsValue.data_type,
        date: propsValue.date,
        hl: propsValue.hl,
        tz: propsValue.tz,
      }

      const response = await client.deepserp.createTask({
        actor: 'scraper.google.trends',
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
