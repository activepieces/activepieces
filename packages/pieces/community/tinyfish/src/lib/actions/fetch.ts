import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { tinyfishAuth } from '../auth';
import { TINYFISH_FETCH_URL, cleanList, tinyfishClient } from '../common/client';

export const fetchAction = createAction({
  auth: tinyfishAuth,
  name: 'fetch',
  classification: 'READ',
  displayName: 'Fetch Page Content',
  description:
    'Read up to 10 URLs in a real browser, including JavaScript-heavy pages, and get clean Markdown, HTML or JSON.',
  audience: 'both',
  aiMetadata: {
    description:
      "Fetch a known list of web URLs (up to 10 per request) through TinyFish Fetch and return each page's title, description and clean content as Markdown (default), cleaned HTML or a JSON document tree. Pages that need JavaScript are rendered in a real browser. Use it when you already have the pages and want their readable content rather than searching for them. Failures are reported per URL in the errors array, so one bad URL does not fail the others. Read-only and idempotent.",
    idempotent: true,
  },
  props: {
    urls: Property.Array({
      displayName: 'URLs',
      description: 'The URLs to fetch (max 10).',
      required: true,
    }),
    format: Property.StaticDropdown({
      displayName: 'Format',
      description: 'Output format for the extracted content.',
      required: false,
      defaultValue: 'markdown',
      options: {
        options: [
          { label: 'Markdown', value: 'markdown' },
          { label: 'HTML', value: 'html' },
          { label: 'JSON', value: 'json' },
        ],
      },
    }),
    links: Property.Checkbox({
      displayName: 'Include Links',
      description: 'Also return the outbound links found on each page.',
      required: false,
      defaultValue: false,
    }),
    image_links: Property.Checkbox({
      displayName: 'Include Image Links',
      description: 'Also return the image URLs found on each page.',
      required: false,
      defaultValue: false,
    }),
    purpose: Property.LongText({
      displayName: 'Purpose',
      description: 'Optional short statement of what the content will be used for.',
      required: false,
    }),
  },
  async run(context) {
    const urls = cleanList(context.propsValue.urls as unknown[] | undefined);
    if (urls.length === 0) {
      throw new Error('At least one URL is required.');
    }
    if (urls.length > 10) {
      throw new Error('TinyFish Fetch accepts at most 10 URLs per request.');
    }

    const body: Record<string, unknown> = {
      urls,
      format: context.propsValue.format || 'markdown',
    };
    if (context.propsValue.links) body['links'] = true;
    if (context.propsValue.image_links) body['image_links'] = true;
    if (context.propsValue.purpose) body['purpose'] = context.propsValue.purpose;

    return await tinyfishClient.request({
      apiKey: context.auth.secret_text,
      baseUrl: TINYFISH_FETCH_URL,
      method: HttpMethod.POST,
      path: '/',
      body,
      timeout: 120000,
    });
  },
});
