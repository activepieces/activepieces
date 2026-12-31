import { createAction, Property } from '@activepieces/pieces-framework';
import { KnowledgeArticleSchema } from '../common/types';
import { createServiceNowClient, servicenowAuth } from '../common/props';

export const getKnowledgeArticleAction = createAction({
  auth: servicenowAuth,
  name: 'get_knowledge_article',
  classification: 'READ',
  displayName: 'Get Knowledge Article',
  description:
    'Retrieve the full content of a knowledge article by sys_id',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches the full content of a single knowledge base article by its sys_id; use Search Knowledge Articles first if you only have a KB number. Effectively a read, and idempotent unless the optional Increment View Count flag is enabled, which bumps the article view counter each call. Requires the article sys_id.',
    idempotent: true,
  },
  props: {
    article_sys_id: Property.ShortText({
      displayName: 'Article Sys ID',
      description: 'The Sys ID or the KB number.',
      placeholder: 'KB0010001',
      required: true,
    }),
    update_view: Property.Checkbox({
      displayName: 'Increment View Count',
      description: "Adds one to the article's view counter.",
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'article',
      display: 'section',
      label: 'Article',
      icon: 'file',
      props: ['article_sys_id', 'update_view'],
    },
  ],
  async run(context) {
    const { article_sys_id, update_view } = context.propsValue;
    const client = createServiceNowClient(context.auth);

    const result = await client.getKnowledgeArticle({
      article_sys_id,
      update_view,
    });

    return KnowledgeArticleSchema.parse(result);
  },
});
