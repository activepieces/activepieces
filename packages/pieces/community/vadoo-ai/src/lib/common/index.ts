import {
  DropdownState,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { HttpError, httpClient, HttpMethod } from '@activepieces/pieces-common';
import { vadooAiAuth } from '../auth';

export const vadooCommon = {
  voiceDropdown,
  themeDropdown,
  languageDropdown,
  topicDropdown,
  musicDropdown,
  fetchList,
  loadFailed,
  waitNotice,
  waitForResult,
};

function voiceDropdown({
  displayName,
  description,
  width,
}: {
  displayName: string;
  description: string;
  width: PropWidth;
}) {
  return Property.Dropdown({
    auth: vadooAiAuth,
    displayName,
    description,
    width,
    required: false,
    refreshers: [],
    options: async ({ auth }): Promise<DropdownState<string>> => {
      if (!auth) {
        return notConnected();
      }
      try {
        const body = await fetchList({
          apiKey: auth.secret_text,
          path: 'get_voices',
          timeout: 10000,
        });
        const names = toNames(body);
        return loaded(names.length > 0 ? names : FALLBACK_VOICES);
      } catch (error) {
        return loaded(FALLBACK_VOICES);
      }
    },
  });
}

function themeDropdown({ width }: { width: PropWidth }) {
  return listDropdown({
    displayName: 'Caption Theme',
    description: 'Look of the on-screen captions. Empty: Hormozi_1.',
    width,
    path: 'get_themes',
    items: 'themes',
    toValues: toThemeNames,
  });
}

function languageDropdown({
  description,
  width,
}: {
  description: string;
  width: PropWidth;
}) {
  return listDropdown({
    displayName: 'Language',
    description,
    width,
    path: 'get_languages',
    items: 'languages',
    toValues: toNames,
  });
}

function topicDropdown() {
  return listDropdown({
    displayName: 'Topic',
    description: 'Pick Custom to use your own prompt. Empty: Random AI Story.',
    path: 'get_topics',
    items: 'topics',
    toValues: toNames,
    extraValue: 'Custom',
  });
}

function musicDropdown({ width }: { width: PropWidth }) {
  return listDropdown({
    displayName: 'Music',
    description: 'Plays in the background of the video.',
    width,
    path: 'get_background_music',
    items: 'background music',
    toValues: toNames,
  });
}

function waitNotice({ item, extra }: { item: string; extra?: string }) {
  const notice = `This step waits up to 5 minutes for the ${item}. If it takes longer, the step fails, but the ${item} may still finish in your Vadoo account.`;
  return Property.MarkDown({
    variant: MarkdownVariant.INFO,
    value: extra ? `${notice} ${extra}` : notice,
  });
}

async function waitForResult({
  apiKey,
  path,
  id,
  label,
}: {
  apiKey: string;
  path: string;
  id: string | number;
  label: string;
}): Promise<PollResult> {
  const timeoutAt = Date.now() + 5 * 60 * 1000;
  let result: PollResult | undefined;

  do {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    result = await checkResult({ apiKey, path, id });
    if (result?.status === 'complete' || result?.status === 'completed') {
      return result;
    }
    if (result?.status === 'failed') {
      const reason = readError(result);
      throw new Error(
        reason
          ? `${label} failed in Vadoo: ${reason}`
          : `${label} failed in Vadoo.`
      );
    }
  } while (Date.now() < timeoutAt);

  throw new Error(
    result
      ? `${label} is still processing after 5 minutes. Vadoo ID: ${id}`
      : `${label} did not finish within 5 minutes, and the last status check failed. Vadoo ID: ${id}`
  );
}

async function checkResult({
  apiKey,
  path,
  id,
}: {
  apiKey: string;
  path: string;
  id: string | number;
}): Promise<PollResult | undefined> {
  try {
    const response = await httpClient.sendRequest<PollResult | undefined>({
      method: HttpMethod.GET,
      url: `${BASE_URL}/${path}`,
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      queryParams: {
        id: String(id),
      },
    });
    return response.body;
  } catch (error) {
    if (isTemporary(error)) {
      return undefined;
    }
    throw error;
  }
}

async function fetchList({
  apiKey,
  path,
  timeout,
}: {
  apiKey: string;
  path: string;
  timeout?: number;
}): Promise<unknown> {
  const response = await httpClient.sendRequest<unknown>({
    method: HttpMethod.GET,
    url: `${BASE_URL}/${path}`,
    headers: {
      'X-API-KEY': apiKey,
    },
    ...(timeout ? { timeout } : {}),
  });
  return response.body;
}

function listDropdown({
  displayName,
  description,
  width,
  path,
  items,
  toValues,
  extraValue,
}: {
  displayName: string;
  description?: string;
  width?: PropWidth;
  path: string;
  items: string;
  toValues: (body: unknown) => string[];
  extraValue?: string;
}) {
  return Property.Dropdown({
    auth: vadooAiAuth,
    displayName,
    description,
    width,
    required: false,
    refreshers: [],
    options: async ({ auth }): Promise<DropdownState<string>> => {
      if (!auth) {
        return notConnected();
      }
      try {
        const body = await fetchList({ apiKey: auth.secret_text, path });
        const names = toValues(body);
        if (!Array.isArray(body) && names.length === 0) {
          return loadFailed({ items, body });
        }
        const values =
          extraValue && !names.includes(extraValue)
            ? [...names, extraValue]
            : names;
        if (values.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: `No ${items} found.`,
          };
        }
        return loaded(values);
      } catch (error) {
        return loadFailed({ items, error });
      }
    },
  });
}

function notConnected(): DropdownState<string> {
  return {
    disabled: true,
    options: [],
    placeholder: 'Please connect your account first',
  };
}

function loadFailed({
  items,
  error,
  body,
}: {
  items: string;
  error?: unknown;
  body?: unknown;
}): DropdownState<string> {
  return {
    disabled: true,
    options: [],
    placeholder: `Failed to load ${items}. ${loadFailureHint({ error, body })}`,
  };
}

function loadFailureHint({
  error,
  body,
}: {
  error?: unknown;
  body?: unknown;
}): string {
  const response = error instanceof HttpError ? error.response : undefined;
  if (response?.status === 401 || response?.status === 403) {
    return 'Check your connection.';
  }
  if (response?.status === 429) {
    return 'Too many requests. Wait a minute and try again.';
  }
  const reason = readError(response ? response.body : body);
  return reason ? `Vadoo says: ${reason}` : 'Try again later.';
}

function isTemporary(error: unknown): boolean {
  if (!(error instanceof HttpError)) {
    return true;
  }
  const { status } = error.response;
  return status === 408 || status === 429 || status >= 500;
}

function loaded(values: string[]): DropdownState<string> {
  return {
    disabled: false,
    options: values.map((value) => ({ label: value, value })),
  };
}

function toNames(body: unknown): string[] {
  if (!Array.isArray(body)) {
    return [];
  }
  return body.flatMap((item: unknown) => {
    if (typeof item === 'string') {
      return [item];
    }
    if (
      typeof item === 'object' &&
      item !== null &&
      'name' in item &&
      typeof item.name === 'string'
    ) {
      return [item.name];
    }
    return [];
  });
}

function toThemeNames(body: unknown): string[] {
  if (Array.isArray(body) || typeof body !== 'object' || body === null) {
    return toNames(body);
  }
  return Object.entries(body)
    .filter(([, value]) => typeof value === 'object' && value !== null)
    .map(([name]) => name);
}

function readError(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  if ('error' in body && typeof body.error === 'string') {
    return body.error;
  }
  if ('message' in body && typeof body.message === 'string') {
    return body.message;
  }
  return undefined;
}

const BASE_URL = 'https://viralapi.vadoo.tv/api';

const FALLBACK_VOICES = [
  'Charlie',
  'George',
  'Callum',
  'Sarah',
  'Laura',
  'Charlotte',
];

type PropWidth = 'half' | 'full';

type PollResult = {
  url: string;
  status: string;
};
