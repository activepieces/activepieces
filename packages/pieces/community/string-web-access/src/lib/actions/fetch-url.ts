import { createAction, Property } from '@activepieces/pieces-framework';
import { stringWebAccessAuth } from '../auth';
import { PageFormat, stringWebAccessPage } from '../common/page';

export const fetchUrl = createAction({
  auth: stringWebAccessAuth,
  name: 'fetch_url',
  classification: 'READ',
  displayName: 'Fetch URL',
  description: 'Fetch a web page and return its content as Markdown or as the original response.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches one URL with a GET request and returns the page content (Markdown by default) with the status code the site answered with and the final URL after redirects. Pick this when you already know the URL; use Search Web to find one, Map Site URLs to list the pages of a site, and Extract Data From URL when you need named fields. Safe to retry.',
    idempotent: true,
  },
  props: {
    url: Property.ShortText({
      displayName: 'URL',
      description: 'The full address of the page, for example `https://example.com/pricing`.',
      required: true,
    }),
    format: Property.StaticDropdown<PageFormat, true>({
      displayName: 'Format',
      description: 'Markdown is the easiest input for an AI step. Original returns the page as the site sent it.',
      required: true,
      defaultValue: 'markdown',
      options: {
        disabled: false,
        options: [
          { label: 'Markdown', value: 'markdown' },
          { label: 'Original', value: 'original' },
        ],
      },
    }),
    mainContentOnly: Property.Checkbox({
      displayName: 'Main Content Only',
      description: 'Leave out navigation, headers and footers. Applies to Markdown only.',
      required: false,
      defaultValue: false,
    }),
    executeJS: Property.Checkbox({
      displayName: 'Render JavaScript',
      description:
        "Load the page in a browser and run its scripts before reading it. Turn this on when content that appears after the page loads is missing. Can't be combined with Custom Headers.",
      required: false,
      defaultValue: false,
    }),
    countryCode: Property.ShortText({
      displayName: 'Country Code',
      description: 'Two-letter country code, such as `US` or `DE`, to fetch the page as a visitor from that country.',
      required: false,
    }),
    headers: Property.Object({
      displayName: 'Custom Headers',
      description: "Request headers to send to the site, up to 50. Can't be combined with Render JavaScript.",
      required: false,
    }),
  },
  async run(context) {
    const { propsValue } = context;
    const headers = stringWebAccessPage.headersToSend({ headers: propsValue.headers });
    if (propsValue.executeJS && headers !== null) {
      throw new Error('Render JavaScript and Custom Headers cannot be used together. Turn one of them off.');
    }
    return stringWebAccessPage.fetchPage({
      apiKey: context.auth.secret_text,
      format: propsValue.format,
      operation: 'fetch',
      body: {
        url: propsValue.url,
        ...(propsValue.mainContentOnly ? { mainContentOnly: true } : {}),
        ...(propsValue.executeJS ? { executeJS: true } : {}),
        ...(propsValue.countryCode ? { countryCode: propsValue.countryCode.trim() } : {}),
        ...(headers !== null ? { headers } : {}),
      },
    });
  },
});
