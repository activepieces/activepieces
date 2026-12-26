import { randomUUID } from 'crypto';
import { createAction, Property } from '@activepieces/pieces-framework';
import { brightDataAuth } from '../auth';
import { brightDataPage, PageFormat } from '../common/page';
import { brightDataProps } from '../common/props';
import { readWebPageOutputSchema } from '../output-schemas';

export const readWebPageAction = createAction({
  auth: brightDataAuth,
  name: 'read_web_page',
  classification: 'READ',
  displayName: 'Read Web Page',
  description: 'Get any public web page as Markdown, HTML or a screenshot, including pages that block bots.',
  audience: 'both',
  aiMetadata: {
    description:
      'Reads one public web page through Bright Data Web Unlocker, which handles CAPTCHAs, JavaScript and blocking, and returns it as Markdown, HTML or a screenshot. Use it when you have the exact URL; use Search the Web to find one first. When you need specific fields from a well-known site, Run Scraper returns clean JSON instead. A page that no longer exists can come back as a not-found page, so check the content. Safe to retry; each call uses one Bright Data request.',
    idempotent: true,
  },
  outputSchema: readWebPageOutputSchema,
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'The full address of the page, such as https://example.com/pricing.',
      required: true,
      placeholder: 'https://example.com/pricing',
    }),
    format: Property.StaticDropdown<PageFormat>({
      displayName: 'Format',
      description: 'Markdown is the easiest to read or pass to an AI step.',
      required: true,
      defaultValue: 'markdown',
      options: {
        options: [
          { label: 'Markdown', value: 'markdown' },
          { label: 'HTML', value: 'html' },
          { label: 'Screenshot (PNG)', value: 'screenshot' },
        ],
      },
    }),
    country: brightDataProps.country({ description: 'Two-letter country to open the page from, such as us or de.' }),
    zone: brightDataProps.zone({ product: 'unblocker' }),
  },
  async run({ auth, propsValue, files }) {
    const format = propsValue.format ?? 'markdown';
    const page = await brightDataPage.readPage({
      apiKey: auth.secret_text,
      url: propsValue.url,
      format,
      country: brightDataProps.normalizeCountry(propsValue.country),
      zone: propsValue.zone,
    });
    const isScreenshot = format === 'screenshot';
    return {
      url: page.url,
      format,
      content: isScreenshot ? null : page.data.toString('utf8'),
      screenshot_url: isScreenshot ? await files.write({ fileName: `screenshot-${randomUUID()}.png`, data: page.data }) : null,
    };
  },
});
