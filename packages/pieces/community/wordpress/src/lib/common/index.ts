import {
  DropdownOption,
  Property,
} from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpError,
  HttpMethod,
  HttpRequest,
} from '@activepieces/pieces-common';
import { wordpressAuth } from '../..';
import { wordpressApi, WordpressApiError } from './client';
export type WordPressMedia = { id: string; title: { rendered: string } };

const PAGE_HEADER = 'x-wp-totalpages';

export const wordpressCommon = {
  featured_media_file: Property.File({
    displayName: 'Featured Image File',
    required: false,
    description: 'Upload an image or paste its URL. Overrides Featured Image.',
  }),
  authors: Property.Dropdown({
    auth: wordpressAuth,
    displayName: 'Author',
    description: 'Only posts by this author. Empty means any author.',
    required: false,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }
      const connection = auth.props;
      const websiteUrl = connection.website_url;
      if (!connection?.username || !connection?.password || !websiteUrl) {
        return {
          disabled: true,
          placeholder: 'Please connect your account first',
          options: [],
        };
      }
      try {
        const authors = await fetchAllPages<{ id: string; name: string }>({
          url: `${wordpressApi.normalizeSiteUrl(websiteUrl)}/wp-json/wp/v2/users`,
          username: connection.username,
          password: connection.password,
          queryParams: { per_page: '100' },
        });
        return {
          options: authors.items.map((usr) => {
            return { value: usr.id, label: usr.name };
          }),
          placeholder: authors.truncated
            ? 'Showing the first authors only. Type the ID, or map it from an earlier step.'
            : undefined,
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorMessage({ error }),
        };
      }
    },
  }),
  tags: Property.MultiSelectDropdown<string, false,typeof wordpressAuth>({
    auth: wordpressAuth,
    description: 'Pick existing tags. Create new ones in WordPress.',
    displayName: 'Tags',
    required: false,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }
      const connection = auth.props;

      try {
        let pageCursor = 1;
        const getTagsParams = {
          websiteUrl: connection.website_url,
          username: connection.username,
          password: connection.password,
          page: pageCursor,
        };
        const result: { id: string; name: string }[] = [];
        let truncated = false;
        let hasNext = true;
        let tags: { tags: { id: string; name: string }[]; totalPages: number | undefined } = await wordpressCommon.getTags(getTagsParams);
        while (hasNext) {
          result.push(...tags.tags);
          const more = hasMorePages({ page: pageCursor, totalPages: tags.totalPages, count: tags.tags.length, perPage: DROPDOWN_PER_PAGE });
          hasNext = more && pageCursor < MAX_DROPDOWN_PAGES;
          truncated = more && pageCursor >= MAX_DROPDOWN_PAGES;
          if (hasNext) {
            pageCursor++;
            const next = await pageOrEnd({
              load: () => wordpressCommon.getTags({ ...getTagsParams, page: pageCursor }),
            });
            if (next === undefined) {
              hasNext = false;
            } else {
              tags = next;
            }
          }
        }
        if (result.length === 0) {
          return {
            disabled: true,
            options: [],
            placeholder: 'No tags found. Create some in WordPress first.',
          };
        }
        const options = result.map((res) => {
          return {
            label: res.name,
            value: res.id,
          };
        });
        return {
          placeholder: truncated
            ? 'Showing the first tags only. Type one ID, or map a list of IDs from an earlier step.'
            : undefined,
          options: options,
          disabled: false,
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorMessage({ error }),
        };
      }
    },
  }),
  categories: Property.MultiSelectDropdown<string, false,typeof wordpressAuth>({
    auth: wordpressAuth,
    description:
      'Pick existing categories. Create new ones in WordPress.',
    displayName: 'Categories',
    required: false,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }
      const connection = auth.props;

      try {
        let pageCursor = 1;
        const getTagsParams = {
          websiteUrl: connection.website_url,
          username: connection.username,
          password: connection.password,
          page: pageCursor,
        };
        const result: { id: string; name: string }[] = [];
        let categories: { categories: { id: string; name: string }[]; totalPages: number | undefined } = await wordpressCommon.getCategories(getTagsParams);
        let truncated = false;
        let hasNext = true;
        while (hasNext) {
          result.push(...categories.categories);
          const more = hasMorePages({ page: pageCursor, totalPages: categories.totalPages, count: categories.categories.length, perPage: DROPDOWN_PER_PAGE });
          hasNext = more && pageCursor < MAX_DROPDOWN_PAGES;
          truncated = more && pageCursor >= MAX_DROPDOWN_PAGES;
          if (hasNext) {
            pageCursor++;
            const next = await pageOrEnd({
              load: () => wordpressCommon.getCategories({ ...getTagsParams, page: pageCursor }),
            });
            if (next === undefined) {
              hasNext = false;
            } else {
              categories = next;
            }
          }
        }
        if (result.length === 0) {
          return {
            disabled: true,
            options: [],
            placeholder: 'No categories found. Create some in WordPress first.',
          };
        }
        const options = result.map((res) => {
          return {
            label: res.name,
            value: res.id,
          };
        });
        return {
          placeholder: truncated
            ? 'Showing the first categories only. Type one ID, or map a list of IDs from an earlier step.'
            : undefined,
          options: options,
          disabled: false,
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorMessage({ error }),
        };
      }
    },
  }),
  featured_media: Property.Dropdown({
    auth: wordpressAuth,
    description: 'Pick an image already in your media library.',
    displayName: 'Featured Image',
    required: false,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }
      const connection = auth.props;

      try {
        let pageCursor = 1;
        const getMediaParams = {
          websiteUrl: connection.website_url,
          username: connection.username,
          password: connection.password,
          page: pageCursor,
        };
        const result: WordPressMedia[] = [];
        let truncated = false;
        let hasNext = true;
        let media: { media: WordPressMedia[]; totalPages: number | undefined } = await wordpressCommon.getMedia(getMediaParams);
        while (hasNext) {
          result.push(...media.media);
          const more = hasMorePages({ page: pageCursor, totalPages: media.totalPages, count: media.media.length, perPage: DROPDOWN_PER_PAGE });
          hasNext = more && pageCursor < MAX_DROPDOWN_PAGES;
          truncated = more && pageCursor >= MAX_DROPDOWN_PAGES;
          if (hasNext) {
            pageCursor++;
            const next = await pageOrEnd({
              load: () => wordpressCommon.getMedia({ ...getMediaParams, page: pageCursor }),
            });
            if (next === undefined) {
              hasNext = false;
            } else {
              media = next;
            }
          }
        }
        if (result.length === 0) {
          return {
            disabled: true,
            options: [],
            placeholder:
              'No images found. Upload some to the media library first.',
          };
        }
        const options = result.map((res) => {
          return {
            label: res.title.rendered,
            value: res.id,
          };
        });
        return {
          placeholder: truncated
            ? 'Showing the first images only. Type one ID, or map a list of IDs from an earlier step.'
            : undefined,
          options: options,
          disabled: false,
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorMessage({ error }),
        };
      }
    },
  }),
  status: Property.StaticDropdown({
    description: 'Publish now, schedule it, or save as a draft.',
    displayName: 'Status',
    required: false,
    options: {
      disabled: false,
      options: [
        { value: 'publish', label: 'Published' },
        { value: 'future', label: 'Scheduled' },
        { value: 'draft', label: 'Draft' },
        { value: 'pending', label: 'Pending' },
        { value: 'private', label: 'Private' },
      ],
    },
  }),
  updateStatus: Property.StaticDropdown({
    description:
      'Publish now, schedule it, save as a draft, or move the post to the trash after saving the other changes.',
    displayName: 'Status',
    required: false,
    options: {
      disabled: false,
      options: [
        { value: 'publish', label: 'Published' },
        { value: 'future', label: 'Scheduled' },
        { value: 'draft', label: 'Draft' },
        { value: 'pending', label: 'Pending' },
        { value: 'private', label: 'Private' },
        { value: 'trash', label: 'Trash' },
      ],
    },
  }),
  post: Property.Dropdown({
    auth: wordpressAuth,
    displayName: 'Post',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }
          const connection = auth.props;
      const websiteUrl = connection.website_url;
      if (!connection?.username || !connection?.password || !websiteUrl) {
        return {
          disabled: true,
          placeholder: 'Please connect your account first',
          options: [],
        };
      }
      try {
        const posts = await fetchPostsAnyStatus({
          websiteUrl: wordpressApi.normalizeSiteUrl(websiteUrl),
          username: connection.username,
          password: connection.password,
        });
        const postOptions: DropdownOption<number>[] = posts.items.map(
          (post) => ({
            label: post.title.rendered ? post.title.rendered : post.id.toString(),
            value: post.id,
          })
        );
        if (postOptions.length === 0) {
          return {
            disabled: true,
            options: [],
            placeholder: 'No posts found on this site.',
          };
        }
        return {
          disabled: false,
          options: postOptions,
          placeholder: posts.truncated
            ? 'Showing the newest posts only. Type the ID, or map it from an earlier step.'
            : undefined,
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: dropdownErrorMessage({ error }),
        };
      }
    },
  }),
  async getMedia(params: {
    websiteUrl: string;
    username: string;
    password: string;
    page: number;
  }): Promise<{ media: WordPressMedia[]; totalPages: number | undefined }> {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${wordpressApi.normalizeSiteUrl(params.websiteUrl)}/wp-json/wp/v2/media`,
      queryParams: {
        per_page: String(DROPDOWN_PER_PAGE),
        page: params.page.toString(),
      },
      authentication: {
        type: AuthenticationType.BASIC,
        username: params.username,
        password: params.password,
      },
    };
    const response = await wordpressApi.sendRequest<WordPressMedia[]>(request);
    if (!Array.isArray(response.body)) {
      throw notAListError({ url: request.url, status: response.status });
    }
    return {
      media: response.body,
      totalPages: readTotalPages({ headers: response.headers }),
    };
  },
  async getTags(params: {
    websiteUrl: string;
    username: string;
    password: string;
    page: number;
  }): Promise<{ tags: { id: string; name: string }[]; totalPages: number | undefined }> {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${wordpressApi.normalizeSiteUrl(params.websiteUrl)}/wp-json/wp/v2/tags`,
      queryParams: {
        per_page: String(DROPDOWN_PER_PAGE),
        page: params.page.toString(),
      },
      authentication: {
        type: AuthenticationType.BASIC,
        username: params.username,
        password: params.password,
      },
    };
    const response = await wordpressApi.sendRequest<
      { id: string; name: string }[]
    >(request);
    if (!Array.isArray(response.body)) {
      throw notAListError({ url: request.url, status: response.status });
    }
    return {
      tags: response.body,
      totalPages: readTotalPages({ headers: response.headers }),
    };
  },
  async getCategories(params: {
    websiteUrl: string;
    username: string;
    password: string;
    page: number;
  }): Promise<{ categories: { id: string; name: string }[]; totalPages: number | undefined }> {
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url: `${wordpressApi.normalizeSiteUrl(params.websiteUrl)}/wp-json/wp/v2/categories`,
      authentication: {
        type: AuthenticationType.BASIC,
        username: params.username,
        password: params.password,
      },
      queryParams: {
        per_page: String(DROPDOWN_PER_PAGE),
        page: params.page.toString(),
      },
    };
    const response = await wordpressApi.sendRequest<
      { id: string; name: string }[]
    >(request);
    if (!Array.isArray(response.body)) {
      throw notAListError({ url: request.url, status: response.status });
    }
    return {
      categories: response.body,
      totalPages: readTotalPages({ headers: response.headers }),
    };
  },
};

async function fetchAllPages<T>({
  url,
  username,
  password,
  queryParams,
}: {
  url: string;
  username: string;
  password: string;
  queryParams: Record<string, string>;
}): Promise<{ items: T[]; truncated: boolean }> {
  const items: T[] = [];
  const perPage = Number(queryParams['per_page'] ?? DROPDOWN_PER_PAGE);
  let currentPage = 0;
  let more = true;
  while (more && currentPage < MAX_DROPDOWN_PAGES) {
    currentPage += 1;
    const request: HttpRequest = {
      method: HttpMethod.GET,
      url,
      authentication: {
        type: AuthenticationType.BASIC,
        username,
        password,
      },
      queryParams: { ...queryParams, page: currentPage.toString() },
    };
    const response = currentPage > 1
      ? await pageOrEnd({ load: () => wordpressApi.sendRequest<T[]>(request) })
      : await wordpressApi.sendRequest<T[]>(request);
    if (response === undefined) {
      more = false;
      break;
    }
    if (!Array.isArray(response.body)) {
      throw notAListError({ url, status: response.status });
    }
    const pageItems: T[] = response.body;
    items.push(...pageItems);
    more = hasMorePages({
      page: currentPage,
      totalPages: readTotalPages({ headers: response.headers }),
      count: pageItems.length,
      perPage,
    });
  }
  return { items, truncated: more };
}

function readTotalPages({ headers }: { headers?: Record<string, unknown> }): number | undefined {
  const raw = headers?.[PAGE_HEADER];
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function hasMorePages({
  page,
  totalPages,
  count,
  perPage,
}: {
  page: number;
  totalPages: number | undefined;
  count: number;
  perPage: number;
}): boolean {
  if (count === 0) {
    return false;
  }
  return totalPages === undefined ? count >= perPage : page < totalPages;
}

function notAListError({ url, status }: { url: string; status: number }): WordpressApiError {
  return new WordpressApiError({
    status,
    code: 'non_json_response',
    data: {},
    message: `WordPress did not return a list from ${url}. The REST API is not reachable at /wp-json: set Settings > Permalinks to any option other than "Plain", check the Website URL, and check that no security plugin blocks the REST API. [HTTP ${status}, code non_json_response]`,
  });
}

async function fetchPostsAnyStatus({
  websiteUrl,
  username,
  password,
}: {
  websiteUrl: string;
  username: string;
  password: string;
}): Promise<{ items: DropdownPost[]; truncated: boolean }> {
  const url = `${websiteUrl}/wp-json/wp/v2/posts`;
  const queryParams = { orderby: 'date', order: 'desc', per_page: '50' };
  try {
    return await fetchAllPages<DropdownPost>({
      url,
      username,
      password,
      queryParams: { ...queryParams, status: 'any' },
    });
  } catch (error) {
    if (isInvalidParamError({ error })) {
      return fetchAllPages<DropdownPost>({ url, username, password, queryParams });
    }
    throw error;
  }
}

async function pageOrEnd<T>({ load }: { load: () => Promise<T> }): Promise<T | undefined> {
  try {
    return await load();
  } catch (error) {
    if (isPastLastPageError({ error })) {
      return undefined;
    }
    throw error;
  }
}

function isPastLastPageError({ error }: { error: unknown }): boolean {
  if (error instanceof HttpError) {
    const body = error.response.body;
    return (
      error.response.status === 400 &&
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      (body.code === 'rest_post_invalid_page_number' ||
        body.code === 'rest_user_invalid_page_number')
    );
  }
  return false;
}

function isInvalidParamError({ error }: { error: unknown }): boolean {
  if (error instanceof HttpError) {
    const body = error.response.body;
    return (
      error.response.status === 400 &&
      typeof body === 'object' &&
      body !== null &&
      'code' in body &&
      body.code === 'rest_invalid_param'
    );
  }
  return false;
}

function dropdownErrorMessage({ error }: { error: unknown }): string {
  if (error instanceof WordpressApiError) {
    return error.message;
  }
  if (error instanceof HttpError) {
    const body = error.response.body;
    const hasJsonError = typeof body === 'object' && body !== null && 'code' in body;
    const { code, message } = wordpressApi.readErrorBody(body);
    return hasJsonError
      ? `WordPress returned HTTP ${error.response.status} (${code}): ${message}`
      : `WordPress returned HTTP ${error.response.status}. Check the connection.`;
  }
  return 'Could not load options from WordPress. Check the connection.';
}

const MAX_DROPDOWN_PAGES = 20;
const DROPDOWN_PER_PAGE = 100;

type DropdownPost = { id: number; title: { rendered: string } };
