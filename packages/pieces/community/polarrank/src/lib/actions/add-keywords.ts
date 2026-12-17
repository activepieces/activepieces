import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

export const addKeywordsAction = createAction({
  auth: polarRankAuth,
  name: 'add_keywords',
  classification: 'WRITE',
  displayName: 'Add Keywords',
  description: "Adds keywords to a site's keyword plan.",
  audience: 'both',
  aiMetadata: {
    description:
      "Add up to 200 keywords to a Polar Rank site's keyword plan without writing articles yet. Use \"Write an Article\" to write one immediately.",
    idempotent: true,
  },
  props: {
    site: polarRankProps.site,
    keywords: Property.Array({
      displayName: 'Keywords',
      description: 'One keyword or buyer question per item (up to 200).',
      required: true,
    }),
  },
  async run(context) {
    const keywords = context.propsValue.keywords
      .map((keyword) => String(keyword).trim())
      .filter((keyword) => keyword.length > 0);
    if (keywords.length === 0) {
      throw new Error('Add at least one keyword.');
    }
    if (keywords.length > 200) {
      throw new Error('Polar Rank accepts up to 200 keywords per call.');
    }
    return polarRankApi.request<Record<string, unknown>>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/sites/${encodeURIComponent(context.propsValue.site)}/keywords`,
      body: { keywords },
    });
  },
});
