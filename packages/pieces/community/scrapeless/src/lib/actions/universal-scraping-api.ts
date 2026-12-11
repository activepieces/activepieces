import { createAction, Property } from '@activepieces/pieces-framework';
import { scrapelessApiAuth } from '../auth';
import { proxyCountryOptions } from '../constants';
import { createScrapelessClient } from '../services/scrapeless-api-client';

export const universalScrapingApi = createAction({
  auth: scrapelessApiAuth,
  name: 'universal_scraping_api',
  classification: 'READ',
  displayName: 'Universal Scraping',
  description: 'Scrape protected or dynamic pages that block ordinary scrapers.',
  audience: 'both',
  aiMetadata: { description: 'Scrapes a target URL through Scrapeless\'s web unlocker, which automatically bypasses anti-bot/anti-scraping protections and can render JavaScript-heavy pages headlessly via a chosen proxy country. Choose this over the basic scrape action when the page is protected, dynamic, or blocks ordinary scrapers; optional JS instructions and resource-blocking rules tune the render. Requires a target URL; read-only and idempotent with no side effects.', idempotent: true },
  props: {
    url: Property.ShortText({
      displayName: 'Page URL',
      description: 'The page to scrape, including https://.',
      placeholder: 'https://example.com/products',
      required: true,
    }),
    js_render: Property.Checkbox({
      displayName: 'Render JavaScript',
      description: "Run the page's scripts first. Needed for dynamic pages.",
      advanced: true,
      required: false,
      defaultValue: true,
    }),
    headless: Property.Checkbox({
      displayName: 'Headless Browser',
      description: 'Load the page in a browser without a visible window.',
      advanced: true,
      required: false,
      defaultValue: true,
    }),
    country: Property.StaticDropdown({
      displayName: 'Proxy Country',
      description: 'Where the request appears to come from.',
      required: false,
      defaultValue: 'ANY',
      options: {
        options: proxyCountryOptions,
      },
    }),
    js_instructions: Property.Json({
      displayName: 'Browser Instructions',
      description: 'Steps to run on the page before reading it, as JSON.',
      advanced: true,
      required: false,
      defaultValue: [{ "wait": 1000 }],
    }),
    block: Property.Json({
      displayName: 'Blocked Resources',
      description: 'Resource types and URLs to skip while loading, as JSON.',
      advanced: true,
      required: false,
      defaultValue: { "resources": ["image", "font", "script"], "urls": ["https://example.com"] },
    }),
  },
  propertyGroups: [
    { key: 'page', display: 'section', label: 'Page', icon: 'file', props: ['url', 'country'] },
  ],

  async run({ propsValue, auth }) {
    try {
      const client = createScrapelessClient(auth.secret_text);

      const input = {
        url: propsValue.url,
        js_render: propsValue.js_render,
        headless: propsValue.headless,
        js_instructions: propsValue.js_instructions,
        block: propsValue.block,
      }

      const proxy = {
        country: propsValue.country,
      }

      const response = await client.universal.scrape({
        actor: 'unlocker.webunlocker',
        input,
        proxy,
      })

      return {
        success: true,
        data: response || null,
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

      return {
        success: false,
        error: errorMessage,
      }
    }
  },
});
