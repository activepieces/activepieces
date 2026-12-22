import { AuthenticationType, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { facebookPagesAuth } from '../auth';

async function graphRequest<T>({ accessToken, method, path, queryParams, body }: GraphRequest): Promise<T> {
  const response = await httpClient.sendRequest<T>({
    method,
    url: `${GRAPH_API_URL}/${path}`,
    queryParams: compactQuery({ query: queryParams ?? {} }),
    body,
    authentication: { type: AuthenticationType.BEARER_TOKEN, token: accessToken },
  });
  return response.body;
}

async function pageRequest<T>({ auth, pageId, ...request }: PageRequest): Promise<T> {
  const accessToken = await getPageAccessToken({ auth, pageId });
  return graphRequest<T>({ accessToken, ...request });
}

async function getPageAccessToken({ auth, pageId }: { auth: OAuth2PropertyValue; pageId: string }): Promise<string> {
  const page = await graphRequest<{ access_token?: string }>({
    accessToken: auth.access_token,
    method: HttpMethod.GET,
    path: objectPath({ id: pageId }),
    queryParams: { fields: 'access_token' },
  });
  if (!page.access_token) {
    throw new Error(
      `No Page access token was returned for Page ${pageId}. The connected account needs a role on this Page; List Managed Pages shows the Pages it can use.`
    );
  }
  return page.access_token;
}

async function listAllPages({ accessToken }: { accessToken: string }): Promise<FacebookPage[]> {
  const pages: FacebookPage[] = [];
  let after: string | undefined;
  do {
    const response = await graphRequest<GraphList<FacebookPage>>({
      accessToken,
      method: HttpMethod.GET,
      path: 'me/accounts',
      queryParams: { fields: 'id,name,access_token', limit: '100', after },
    });
    pages.push(...(response.data ?? []));
    after = response.paging?.next ? response.paging.cursors?.after : undefined;
  } while (after);
  return pages;
}

/**
 * Facebook can complete the login dialog without any Page being usable by the token: the
 * pages_show_list permission can stay ungranted, or no Page gets allowed. In both cases
 * me/accounts succeeds with an empty list, which looks like a broken connection. Inspect the
 * granted permissions and fail with the reason instead.
 */
async function throwNoPagesError({ accessToken }: { accessToken: string }): Promise<never> {
  const response = await graphRequest<{ data?: { permission: string; status: string }[] }>({
    accessToken,
    method: HttpMethod.GET,
    path: 'me/permissions',
  });
  const granted = new Set(
    (response.data ?? []).filter((entry) => entry.status === 'granted').map((entry) => entry.permission)
  );
  if (!granted.has('pages_show_list')) {
    throw new Error(
      'The Facebook login did not grant the pages_show_list permission, so no Pages can be listed. Reconnect the account and keep the Pages permission enabled on the Facebook consent screen.'
    );
  }
  throw new Error(
    'Facebook returned no Pages for this account. Reconnect and make sure the Page is selected on the Facebook consent screen. Pages only appear for accounts that have a role on the Page, so ask a Page admin to give your account a task on it if the list stays empty.'
  );
}

function objectPath({ id }: { id: string }): string {
  return encodeURIComponent(id.trim());
}

function toCursorPage<T>({ response }: { response: GraphList<T> }) {
  const items = response.data ?? [];
  return {
    items,
    count: items.length,
    next_cursor: response.paging?.next ? response.paging.cursors?.after ?? null : null,
  };
}

function cursorQuery({ limit, after }: { limit?: number; after?: string }): Record<string, string | undefined> {
  return {
    limit: String(Math.min(MAX_PAGE_LIMIT, Math.max(1, Math.floor(limit ?? DEFAULT_PAGE_LIMIT)))),
    after: isProvided(after) ? after.trim() : undefined,
  };
}

function fieldsQuery({ fields, defaultFields }: { fields: unknown; defaultFields: string }): string {
  const requested = Array.isArray(fields)
    ? fields.filter((field): field is string => typeof field === 'string' && field.trim().length > 0).map((field) => field.trim())
    : [];
  return requested.length > 0 ? requested.join(',') : defaultFields;
}

function toScheduledUnixTime({ value }: { value: string }): number {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    throw new Error('Scheduled Publish Time must be a valid ISO 8601 date and time.');
  }
  if (timestamp < Date.now() + MIN_SCHEDULE_LEAD_MS) {
    throw new Error('Scheduled Publish Time must be at least 10 minutes in the future.');
  }
  return Math.floor(timestamp / 1000);
}

function isProvided(value: string | undefined | null): value is string {
  return value !== undefined && value !== null && value.trim().length > 0;
}

function compactQuery({ query }: { query: Record<string, string | undefined> }): Record<string, string> {
  return Object.fromEntries(
    Object.entries(query).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== '')
  );
}

const GRAPH_API_URL = 'https://graph.facebook.com/v23.0';
const DEFAULT_PAGE_LIMIT = 25;
const MAX_PAGE_LIMIT = 100;
const MIN_SCHEDULE_LEAD_MS = 10 * 60 * 1000;

export const facebookPagesCommon = {
  page: Property.Dropdown<FacebookPageDropdown, true, typeof facebookPagesAuth>({
    auth: facebookPagesAuth,
    displayName: 'Page',
    description: 'Pages you gave access to when connecting your account.',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your account' };
      }
      const pages = await listAllPages({ accessToken: auth.access_token }).catch(() => null);
      if (pages === null) {
        return { disabled: true, options: [], placeholder: 'Could not load your Pages, reconnect your account' };
      }
      if (pages.length === 0) {
        return { disabled: false, options: [], placeholder: 'No Pages found. Reconnect and select at least one Page.' };
      }
      return {
        options: pages.map((page) => ({
          label: page.name,
          value: { id: page.id, accessToken: page.access_token },
        })),
        placeholder: 'Choose a Page',
      };
    },
  }),
  message: Property.LongText({
    displayName: 'Message',
    placeholder: 'What do you want to share?',
    required: true,
  }),
  link: Property.ShortText({
    displayName: 'Link',
    description: 'Facebook adds a preview card for this link below the post.',
    placeholder: 'https://example.com/article',
    required: false,
  }),
  caption: Property.LongText({
    displayName: 'Caption',
    description: 'Post text shown with the photo.',
    required: false,
  }),
  photo: Property.ShortText({
    displayName: 'Photo URL',
    description: 'Public URL of the image, so Facebook can download it.',
    placeholder: 'https://example.com/photo.jpg',
    required: true,
  }),
  title: Property.ShortText({
    displayName: 'Title',
    description: "Name of the video, shown on the Page's Videos tab.",
    required: false,
  }),
  description: Property.LongText({
    displayName: 'Description',
    description: 'Post text shown with the video.',
    required: false,
  }),
  video: Property.ShortText({
    displayName: 'Video URL',
    description: 'Public URL of the video file, up to 1 GB or 20 minutes.',
    placeholder: 'https://example.com/video.mp4',
    required: true,
  }),
  pageId: Property.ShortText({
    displayName: 'Page ID',
    description: 'Numeric ID of a Facebook Page the connected account manages. Find it with List Managed Pages.',
    required: true,
  }),
  postId: Property.ShortText({
    displayName: 'Post ID',
    description:
      'The post ID in PageID_PostID format, as returned in post_id by Create Page Photo Post, in id by Create Page Post, or by Get Page Posts. A photo or video ID is not a post ID.',
    required: true,
  }),
  limit: Property.Number({
    displayName: 'Limit',
    description: `Maximum number of items to return in this page (1 to ${MAX_PAGE_LIMIT}).`,
    required: false,
    defaultValue: DEFAULT_PAGE_LIMIT,
    min: 1,
    max: MAX_PAGE_LIMIT,
    step: 1,
  }),
  after: Property.ShortText({
    displayName: 'After Cursor',
    description: 'The next_cursor value from a previous call, to fetch the next page.',
    required: false,
  }),
  fields: ({ defaultFields }: { defaultFields: string }) =>
    Property.Array({
      displayName: 'Fields',
      description: `Graph API fields to return instead of the defaults (${defaultFields}).`,
      required: false,
    }),
  graphRequest,
  pageRequest,
  getPageAccessToken,
  throwNoPagesError,
  objectPath,
  toCursorPage,
  cursorQuery,
  fieldsQuery,
  toScheduledUnixTime,
  isProvided,
};


type GraphRequest = {
  accessToken: string;
  method: HttpMethod;
  path: string;
  queryParams?: Record<string, string | undefined>;
  body?: Record<string, unknown>;
};

type PageRequest = Omit<GraphRequest, 'accessToken'> & {
  auth: OAuth2PropertyValue;
  pageId: string;
};

type FacebookPage = {
  id: string;
  name: string;
  access_token: string;
};

export type GraphList<T> = {
  data?: T[];
  paging?: {
    cursors?: { before?: string; after?: string };
    next?: string;
  };
};

export type GraphRecord = Record<string, unknown>;

export type FacebookPageDropdown = {
  id: string;
  accessToken: string;
};
