import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { tinyfishAuth } from '../auth';
import { TINYFISH_AGENT_URL, tinyfishClient } from '../common/client';

export const runAgentAction = createAction({
  auth: tinyfishAuth,
  name: 'run_agent',
  classification: 'WRITE',
  displayName: 'Run Web Agent',
  description:
    'Give a web agent a starting URL and a goal in plain language. It works through the site in a cloud browser and returns the result.',
  audience: 'both',
  aiMetadata: {
    description:
      "Start a TinyFish web agent on a starting URL with a natural-language goal (for example: extract the first 5 product names and prices as JSON) and wait for it to finish in a cloud browser. Returns the run status, run ID, the agent's result and any error. Use it for multi-step tasks on a site, such as clicking through pages, filling search forms or extracting data behind dynamic JavaScript; for reading a page as-is, Fetch Page Content is faster. Runs are billed to the TinyFish account and may take a minute or more. Not idempotent: each call starts a new run, and a goal that submits forms can change data on the target site.",
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Starting URL',
      description: 'The page the agent starts on.',
      required: true,
    }),
    goal: Property.LongText({
      displayName: 'Goal',
      description:
        'What the agent should do, in plain language. Say what to return and in what shape, e.g. "Return a JSON array of the first 5 products with name and price".',
      required: true,
    }),
    browser_profile: Property.StaticDropdown({
      displayName: 'Browser Profile',
      description: 'Use Stealth for sites with bot protection.',
      required: false,
      defaultValue: 'lite',
      options: {
        options: [
          { label: 'Lite', value: 'lite' },
          { label: 'Stealth', value: 'stealth' },
        ],
      },
    }),
    proxy_country: Property.ShortText({
      displayName: 'Proxy Country',
      description: 'Optional two-letter country code to route the browser through a proxy in that country, e.g. US.',
      required: false,
    }),
  },
  async run(context) {
    const { url, goal, browser_profile, proxy_country } = context.propsValue;
    const body: Record<string, unknown> = { url: url.trim(), goal };
    if (browser_profile) body['browser_profile'] = browser_profile;
    if (proxy_country) {
      body['proxy_config'] = { enabled: true, country_code: proxy_country.trim().toUpperCase() };
    }

    return await tinyfishClient.request({
      apiKey: context.auth.secret_text,
      baseUrl: TINYFISH_AGENT_URL,
      method: HttpMethod.POST,
      path: '/v1/automation/run',
      body,
      timeout: 600000,
    });
  },
});
