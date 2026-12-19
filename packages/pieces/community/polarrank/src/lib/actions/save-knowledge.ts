import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { polarRankAuth } from '../auth';
import { polarRankApi } from '../common/client';
import { polarRankProps } from '../common/props';

export const saveKnowledgeAction = createAction({
  auth: polarRankAuth,
  name: 'save_knowledge',
  classification: 'WRITE',
  displayName: 'Save Knowledge',
  description:
    "Saves a link or pasted text to a site's knowledge base. Polar Rank extracts facts from it for future articles.",
  audience: 'both',
  aiMetadata: {
    description:
      "Add a source to a Polar Rank site's knowledge base, either a URL (page, PDF, YouTube video, podcast) or pasted text. Articles use these facts and never contradict them. Provide a URL or text. Each call adds a new source.",
    idempotent: false,
  },
  props: {
    site: polarRankProps.site,
    url: Property.ShortText({
      displayName: 'URL',
      description: 'A page, PDF, YouTube video or podcast to learn from. Leave empty if you paste text below.',
      required: false,
    }),
    text: Property.LongText({
      displayName: 'Text',
      description: 'Text to learn from, up to 60,000 characters. Leave empty if you give a URL.',
      required: false,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Optional label for this source, up to 200 characters.',
      required: false,
    }),
  },
  async run(context) {
    const { site, url, text, title } = context.propsValue;
    if (!url && !text) {
      throw new Error('Provide a URL or text.');
    }
    const data = await polarRankApi.request<{ knowledge_id: string; message: string }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: `/sites/${encodeURIComponent(site)}/knowledge`,
      body: {
        ...(url ? { url } : {}),
        ...(text ? { text } : {}),
        ...(title ? { title } : {}),
      },
    });
    return {
      knowledge_id: data.knowledge_id,
      message: data.message,
    };
  },
});
