import {
  createAction,
  Property,
} from '@activepieces/pieces-framework';
import {
  HttpMethod,
  AuthenticationType,
} from '@activepieces/pieces-common';
import { wordpressAuth } from '../..';
import { wordpressApi } from '../common/client';
import { getPostActionOutputSchema } from '../output-schemas';

export const getWordPressPost = createAction({
  auth: wordpressAuth,
  name: 'get_post',
  classification: 'READ',
  description: 'Fetch one post by its ID',
  audience: 'human',
  aiMetadata: { description: 'Fetches a single WordPress post by its numeric post ID via the REST API. Use it to read the current content, status, or metadata of a known post before acting on it. Requires the post ID; read-only and idempotent.', idempotent: true },
  displayName: 'Get Post Details',
  outputSchema: getPostActionOutputSchema,
  props: {
    id: Property.Number({
      description: "Number after post= in the post's edit URL.",
      displayName: 'Post ID',
      required: true,
    }),
  },
  async run(context) {

    return await wordpressApi.sendRequest<{ id: string; name: string }[]>({
      method: HttpMethod.GET,
      url: `${wordpressApi.normalizeSiteUrl(context.auth.props.website_url)}/wp-json/wp/v2/posts/${
        context.propsValue.id
      }`,
      authentication: {
        type: AuthenticationType.BASIC,
        username: context.auth.props.username,
        password: context.auth.props.password,
      },
    });
  },
});
