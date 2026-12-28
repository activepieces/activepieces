import {
  AuthenticationType,
  HttpMethod,
  HttpError,
  HttpRequest,
  createCustomApiCallAction,
  httpClient,
} from '@activepieces/pieces-common';
import {
  PieceAuth,
  Property,
  createPiece,
} from '@activepieces/pieces-framework';
import { PieceCategory } from '@activepieces/pieces-framework';
import { wordpressApi } from './lib/common/client';
import { createWordPressPage } from './lib/actions/create-page.action';
import { createWordPressPost } from './lib/actions/create-post.action';
import { getWordPressPost } from './lib/actions/get-post.action';
import { wordpressNewPost } from './lib/trigger/new-post.trigger';
import { updateWordPressPost } from './lib/actions/update-post.action';
import { listPostsAction } from './lib/actions/list-posts.action';
import { getPostByIdAction } from './lib/actions/get-post-by-id.action';
import { createBlogPostAction } from './lib/actions/create-blog-post.action';
import { updateBlogPostAction } from './lib/actions/update-blog-post.action';
import { trashPostAction } from './lib/actions/trash-post.action';
import { deletePostPermanentlyAction } from './lib/actions/delete-post-permanently.action';
import { listPagesAction } from './lib/actions/list-pages.action';
import { getPageAction } from './lib/actions/get-page.action';
import { createSitePageAction } from './lib/actions/create-site-page.action';
import { updatePageAction } from './lib/actions/update-page.action';
import { trashPageAction } from './lib/actions/trash-page.action';
import { listCategoriesAction } from './lib/actions/list-categories.action';
import { createCategoryAction } from './lib/actions/create-category.action';
import { deleteCategoryAction } from './lib/actions/delete-category.action';
import { listTagsAction } from './lib/actions/list-tags.action';
import { createTagAction } from './lib/actions/create-tag.action';
import { deleteTagAction } from './lib/actions/delete-tag.action';
import { listCommentsAction } from './lib/actions/list-comments.action';
import { createCommentAction } from './lib/actions/create-comment.action';
import { moderateCommentAction } from './lib/actions/moderate-comment.action';
import { deleteCommentAction } from './lib/actions/delete-comment.action';
import { listMediaAction } from './lib/actions/list-media.action';
import { getMediaAction } from './lib/actions/get-media.action';
import { uploadMediaAction } from './lib/actions/upload-media.action';
import { updateMediaDetailsAction } from './lib/actions/update-media-details.action';
import { deleteMediaAction } from './lib/actions/delete-media.action';
import { getCurrentUserAction } from './lib/actions/get-current-user.action';
import { listUsersAction } from './lib/actions/list-users.action';
import { searchSiteContentAction } from './lib/actions/search-site-content.action';
import { getSiteSettingsAction } from './lib/actions/get-site-settings.action';

const markdownPropertyDescription = `
Connect with a WordPress **application password**:

1. In your WordPress admin, open **Users → Profile**.
2. Under **Application Passwords**, type a name and click **Add New Application Password**.
3. Copy the generated password and paste it below together with your username.

Your site must use HTTPS: the password travels with every request. On WordPress older than 5.6, install the [Basic Auth plugin](https://github.com/WP-API/Basic-Auth) and use your login password instead, still over HTTPS.
`;

export const wordpressAuth = PieceAuth.CustomAuth({
  description: markdownPropertyDescription,
  required: true,
  props: {
    username: Property.ShortText({
      displayName: 'Username',
      required: true,
      description: 'The WordPress user the flow acts as.',
    }),
    password: PieceAuth.SecretText({
      displayName: 'Password',
      required: true,
      description:
        'Application password, or the login password with the Basic Auth plugin.',
    }),
    website_url: Property.ShortText({
      displayName: 'Website URL',
      required: true,
      description:
        'Final https address of your WordPress site as it loads in the browser after any redirects. Include the folder for a site in a subfolder, for example https://example.com/blog. Do not include ? or #.',
      placeholder: 'https://example.com',
    }),
  },
  validate: async ({ auth }) => {
    const { username, password, website_url } = auth;
    if (!username || !password || !website_url) {
      return {
        valid: false,
        error: 'Please fill in the username, password and website URL.',
      };
    }
    const siteUrl = website_url.trim().replace(/\/+$/, '');
    if (!hasNoQueryOrFragment(siteUrl)) {
      return {
        valid: false,
        error:
          'Please ensure that the website URL is valid and does not contain ? or #, for example, https://example-website.com or https://example-website.com/blog.',
      };
    }
    if (!isHttps(siteUrl)) {
      return {
        valid: false,
        error:
          'The Website URL must start with https://. Your password is sent with every request, so plain http:// would expose it.',
      };
    }
    try {
      const request: HttpRequest = {
        method: HttpMethod.GET,
        url: `${siteUrl}/wp-json/wp/v2/categories`,
        queryParams: { per_page: '1' },
        followRedirects: false,
        authentication: {
          type: AuthenticationType.BASIC,
          username: username,
          password: password,
        },
      };
      const response = await httpClient.sendRequest<unknown>(request);
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.['location'];
        const target = Array.isArray(location) ? location[0] : location;
        return {
          valid: false,
          error: `The Website URL redirects to ${target ?? 'another address'}. Use the final https address of your site, without redirects.`,
        };
      }
      if (typeof response.body === 'string' || response.body === undefined) {
        return {
          valid: false,
          error: `REST API is not reachable at ${siteUrl}/wp-json. In Settings → Permalinks pick any option other than "Plain", and disable security plugins that block the REST API.`,
        };
      }
      return {
        valid: true,
      };
    } catch (e) {
      if (e instanceof HttpError) {
        const status = e.response.status;
        if (status === 401 || status === 403) {
          const body = e.response.body;
          const code =
            typeof body === 'object' && body !== null && 'code' in body && typeof body.code === 'string'
              ? body.code
              : undefined;
          const vendorMessage =
            typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
              ? body.message
              : undefined;
          const detail = code || vendorMessage ? ` WordPress said: ${withPeriod({ text: [code, vendorMessage].filter(Boolean).join(': ') })}` : '';
          return {
            valid: false,
            error: `Credentials are invalid (HTTP ${status}). Check the username and use an Application Password. A security plugin or your host may also block the REST API or strip the Authorization header.${detail}`,
          };
        }
        if (status === 503) {
          const body = e.response.body;
          const vendorMessage =
            typeof body === 'object' && body !== null && 'message' in body && typeof body.message === 'string'
              ? body.message
              : typeof body === 'string'
                ? body.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
                : '';
          return {
            valid: false,
            error: `The website is temporarily unavailable (HTTP 503), probably in maintenance mode. Try again later.${vendorMessage ? ' WordPress said: ' + vendorMessage : ''}`,
          };
        }
        return {
          valid: false,
          error: `REST API is not reachable at ${siteUrl}/wp-json (HTTP ${status}). In Settings → Permalinks pick any option other than "Plain", and disable security plugins that block the REST API.`,
        };
      }
      const message = e instanceof Error ? e.message : String(e);
      return {
        valid: false,
        error: 'Could not reach the website. ' + message,
      };
    }
  },
});

export const wordpress = createPiece({
  displayName: 'WordPress',
  description: 'Open-source website creation software',

  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/wordpress.png',
  categories: [PieceCategory.MARKETING],
  auth: wordpressAuth,
  authors: [
    'pfernandez98',
    'Salem-Alaa',
    'kishanprmr',
    'MoShizzle',
    'AbdulTheActivePiecer',
    'khaledmashaly',
    'abuaboud',
    'OdaiAhmed99',
  ],
  actions: [
    createWordPressPost,
    createWordPressPage,
    updateWordPressPost,
    getWordPressPost,
    listPostsAction,
    getPostByIdAction,
    createBlogPostAction,
    updateBlogPostAction,
    trashPostAction,
    deletePostPermanentlyAction,
    listPagesAction,
    getPageAction,
    createSitePageAction,
    updatePageAction,
    trashPageAction,
    listCategoriesAction,
    createCategoryAction,
    deleteCategoryAction,
    listTagsAction,
    createTagAction,
    deleteTagAction,
    listCommentsAction,
    createCommentAction,
    moderateCommentAction,
    deleteCommentAction,
    listMediaAction,
    getMediaAction,
    uploadMediaAction,
    updateMediaDetailsAction,
    deleteMediaAction,
    getCurrentUserAction,
    listUsersAction,
    searchSiteContentAction,
    getSiteSettingsAction,
    createCustomApiCallAction({
      baseUrl: (auth) =>
        auth ? `${wordpressApi.normalizeSiteUrl(auth.props.website_url)}/wp-json/wp/v2` : '',
      auth: wordpressAuth,
      authMapping: async (auth) => ({
        Authorization: `Basic ${Buffer.from(
          `${auth.props.username}:${
            auth.props.password
          }`
        ).toString('base64')}`,
      }),
      props: {
        url: {
          description:
            'Full URL, or a path relative to /wp-json/wp/v2 on your site.',
          placeholder: '/posts',
        },
      },
    }),
  ],
  triggers: [wordpressNewPost],
});

function hasNoQueryOrFragment(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return (
      url.search === '' &&
      url.hash === '' &&
      !urlString.includes('?') &&
      !urlString.includes('#')
    );
  } catch {
    return false;
  }
}

function isHttps(urlString: string): boolean {
  try {
    return new URL(urlString).protocol === 'https:';
  } catch {
    return false;
  }
}

function withPeriod({ text }: { text: string }): string {
  const trimmed = text.trim();
  return /[.!?]["')\]]*$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
