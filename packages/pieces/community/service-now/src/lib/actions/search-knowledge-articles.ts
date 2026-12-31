import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { z } from 'zod';
import { KnowledgeSearchResultSchema } from '../common/types';
import { createServiceNowClient, servicenowAuth } from '../common/props';

const LimitSchema = z.number().int().min(1).max(100).default(20);
const OffsetSchema = z.number().int().min(0).default(0);
const FieldsSchema = z.array(z.string()).optional();

export const searchKnowledgeArticlesAction = createAction({
  auth: servicenowAuth,
  name: 'search_knowledge_articles',
  classification: 'SEARCH',
  displayName: 'Search Knowledge Articles',
  description:
    'Search published knowledge base articles using free text. Requires the Knowledge API plugin to be active.',
  audience: 'both',
  aiMetadata: {
    description:
      'Searches published knowledge base articles by free text, optionally scoped to a specific knowledge base or language; leaving the search text empty browses articles rather than filtering to matches. Use to find relevant KB articles, then Get Knowledge Article for full content. Read-only and idempotent; results are paged via limit and offset. Requires the Knowledge API plugin to be active on the instance.',
    idempotent: true,
  },
  props: {
    plugin_note: Property.MarkDown({
      value: 'Your instance needs the Knowledge API plugin (`sn_km_api`).',
      variant: MarkdownVariant.INFO,
    }),
    query: Property.ShortText({
      displayName: 'Search Text',
      description: 'Empty lists articles without a search.',
      required: false,
    }),
    kb: Property.ShortText({
      displayName: 'Knowledge Base',
      description: 'Sys ID. Empty: all.',
      placeholder: 'Sys ID',
      width: 'half',
      required: false,
    }),
    language: Property.ShortText({
      displayName: 'Language',
      description: 'Empty: your default.',
      placeholder: 'en',
      width: 'half',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'From 1 to 100 articles.',
      required: false,
      defaultValue: 20,
    }),
    offset: Property.Number({
      displayName: 'Offset',
      description: 'Articles to skip, to read the next page.',
      required: false,
      defaultValue: 0,
      advanced: true,
    }),
    fields: Property.Array({
      displayName: 'Fields to Return',
      description: 'Article column names. Empty returns the default set.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['plugin_note', 'query', 'kb', 'language'],
    },
    {
      key: 'results',
      display: 'section',
      label: 'Results',
      icon: 'sliders',
      props: ['limit', 'fields'],
    },
  ],
  async run(context) {
    const { query, kb, language, limit, offset, fields } = context.propsValue;

    const client = createServiceNowClient(context.auth);
    const result = await client.searchKnowledgeArticles({
      query,
      kb,
      language,
      limit: LimitSchema.parse(limit ?? 20),
      offset: OffsetSchema.parse(offset ?? 0),
      fields: FieldsSchema.parse(fields),
    });

    return KnowledgeSearchResultSchema.parse(result);
  },
});
