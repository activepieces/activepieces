import {
  AuthenticationType,
  httpClient,
  HttpError,
  HttpMessageBody,
  HttpMethod,
  QueryParams,
} from '@activepieces/pieces-common';
import {
  AppConnectionValueForAuthProperty,
  Property,
  tryCatch,
} from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorUrl } from './api-url';

export const conquerorCommon = {
  apiCall,
  projectPath,
  toList,
  compact,
  toQueryParams,
  isRecord,
  asRecords,
  flattenRow,
  flattenResults,
  projectDropdown: Property.Dropdown({
    displayName: 'Project',
    description:
      'The Conqueror project to run this in. Its market (location and language) is the default for lookups.',
    auth: conquerorAuth,
    refreshers: [],
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your Conqueror account first',
        };
      }
      const { data, error } = await tryCatch(() =>
        apiCall<ListProjectsResponse>({
          auth,
          method: HttpMethod.GET,
          path: '/projects',
        })
      );
      if (error !== null) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Failed to load projects. Check your connection.',
        };
      }
      if (data.projects.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: 'No projects found. Create one in Conqueror first.',
        };
      }
      return {
        disabled: false,
        options: data.projects.map((project) => ({
          label: project.domain
            ? `${project.name} (${project.domain})`
            : project.name,
          value: project.id,
        })),
      };
    },
  }),
  locationCode: Property.Number({
    displayName: 'Location Code',
    description:
      "DataForSEO location code of the market to look up, e.g. 2840 for the United States or 2826 for the United Kingdom. Leave empty to use the project's market.",
    required: false,
  }),
  languageCode: Property.ShortText({
    displayName: 'Language Code',
    description:
      "Language code of the market, e.g. 'en' or 'fr'. Leave empty to use the project's market language.",
    required: false,
  }),
  outputFormat: Property.StaticDropdown({
    displayName: 'Output Format',
    description:
      'Simplified returns one flat row per result, ready for a spreadsheet. Raw returns the full API response.',
    required: false,
    defaultValue: 'rows',
    options: {
      options: [
        { label: 'Simplified Rows (recommended)', value: 'rows' },
        { label: 'Raw API Response', value: 'raw' },
      ],
    },
  }),
};

async function apiCall<T extends HttpMessageBody>({
  auth,
  method,
  path,
  body,
  queryParams,
}: {
  auth: ConquerorAuth;
  method: HttpMethod;
  path: string;
  body?: Record<string, unknown>;
  queryParams?: QueryParams;
}): Promise<T> {
  const { data, error } = await tryCatch(() =>
    httpClient.sendRequest<T>({
      method,
      url: `${conquerorUrl.apiBaseUrl(auth.props.baseUrl)}${path}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: auth.props.apiKey,
      },
      body,
      queryParams,
    })
  );
  if (error !== null) {
    throw toConquerorError(error);
  }
  return data.body;
}

function toConquerorError(error: Error): Error {
  if (!(error instanceof HttpError)) {
    return error;
  }
  const status = error.response.status;
  const message =
    readErrorMessage(error.response.body) ??
    `Conqueror returned HTTP ${status}`;
  return new Error(`${message} (HTTP ${status})`);
}

function readErrorMessage(body: unknown): string | undefined {
  const parsed = typeof body === 'string' ? parseJson(body) : body;
  if (!isRecord(parsed) || !isRecord(parsed['error'])) {
    return undefined;
  }
  const message = parsed['error']['message'];
  return typeof message === 'string' ? message : undefined;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function projectPath({
  projectId,
  suffix,
}: {
  projectId: string;
  suffix: string;
}): string {
  return `/projects/${encodeURIComponent(projectId)}${suffix}`;
}

function toList({
  values,
  label,
  max,
}: {
  values: unknown[] | undefined;
  label: string;
  max: number;
}): string[] {
  const list = (values ?? []).flatMap((value) =>
    typeof value === 'string' || typeof value === 'number'
      ? splitList(String(value))
      : []
  );
  if (list.length === 0) {
    throw new Error(`Enter at least one value in ${label}.`);
  }
  if (list.length > max) {
    throw new Error(
      `${label} takes at most ${max} values, but got ${list.length}. Split them across several runs.`
    );
  }
  return list;
}

function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function compact(values: Record<string, unknown>): Record<string, unknown> {
  return Object.entries(values).reduce<Record<string, unknown>>(
    (result, [key, value]) => {
      const cleaned = typeof value === 'string' ? value.trim() : value;
      if (cleaned === undefined || cleaned === null || cleaned === '') {
        return result;
      }
      return { ...result, [key]: cleaned };
    },
    {}
  );
}

function toQueryParams(
  values: Record<string, string | number | null | undefined>
): QueryParams {
  return Object.entries(compact(values)).reduce<QueryParams>(
    (result, [key, value]) => ({ ...result, [key]: String(value) }),
    {}
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function flattenRow(
  row: Record<string, unknown>,
  prefix = ''
): Record<string, FlatValue> {
  return Object.entries(row).reduce<Record<string, FlatValue>>(
    (result, [key, value]) => {
      const flatKey = prefix ? `${prefix}_${key}` : key;
      if (isRecord(value)) {
        return { ...result, ...flattenRow(value, flatKey) };
      }
      return { ...result, [flatKey]: toFlatValue(value) };
    },
    {}
  );
}

function toFlatValue(value: unknown): FlatValue {
  if (value === undefined || value === null) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.every((item) => !isRecord(item) && !Array.isArray(item))
      ? value.map(String).join(', ')
      : JSON.stringify(value);
  }
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  return String(value);
}

function flattenResults({
  results,
  key,
  rowsKey,
}: {
  results: unknown;
  key: string;
  rowsKey: string;
}): Record<string, FlatValue>[] {
  return asRecords(results).flatMap((result) => {
    const label = toFlatValue(result[key]);
    if (result['ok'] === false) {
      return [{ [key]: label, error: toFlatValue(result['error']) }];
    }
    return asRecords(result[rowsKey]).map((row) => ({
      [key]: label,
      ...flattenRow(row),
      error: null,
    }));
  });
}

type ConquerorAuth = AppConnectionValueForAuthProperty<typeof conquerorAuth>;

type FlatValue = string | number | boolean | null;

type ListProjectsResponse = {
  projects: ConquerorProject[];
};

export type ConquerorProject = {
  id: string;
  name: string;
  domain?: string | null;
  locationCode: number;
  languageCode: string;
  url: string;
};
