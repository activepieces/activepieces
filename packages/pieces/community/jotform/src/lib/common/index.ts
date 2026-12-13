import {
  AppConnectionValueForAuthProperty,
  Property,
  tryCatch,
} from '@activepieces/pieces-framework';
import {
  HttpRequest,
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { jotformAuth } from '../auth';

export const jotformCommon = {
  baseUrl,
  form: Property.Dropdown({
    auth: jotformAuth,
    displayName: 'Form',
    description: 'The form whose new submissions start this flow.',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Jotform account first',
        };
      }
      const authProp = auth.props;
      const { data: options, error } = await tryCatch(() =>
        getUserForms({ apiKey: authProp.apiKey, region: authProp.region })
      );
      if (error || !options) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Failed to load forms. Check your connection.',
        };
      }
      if (options.length === 0) {
        return {
          disabled: false,
          options: [],
          placeholder: 'No forms found. Create one in Jotform first.',
        };
      }
      return {
        options,
        placeholder: 'Select a form',
      };
    },
  }),
  request,

  flattenForForm: (
    prefix: string,
    value: unknown,
    out: Record<string, unknown>
  ): void => {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        out[prefix] = '';
        return;
      }
      value.forEach((item, index) =>
        jotformCommon.flattenForForm(`${prefix}[${index}]`, item, out)
      );
    } else if (typeof value === 'object' && value !== null) {
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length === 0) {
        out[prefix] = '';
        return;
      }
      entries.forEach(([key, nested]) =>
        jotformCommon.flattenForForm(`${prefix}[${key}]`, nested, out)
      );
    } else {
      out[prefix] = value;
    }
  },

  getUserForms,

  subscribeWebhook: async (
    formId: string,
    webhookUrl: string,
    authentication: AppConnectionValueForAuthProperty<typeof jotformAuth>
  ) => {
    const subscribeRequest: HttpRequest = {
      method: HttpMethod.POST,
      url: `${baseUrl(
        authentication.props.region
      )}/form/${formId}/webhooks`,
      headers: {
        APIKEY: authentication.props.apiKey,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: {
        webhookURL: webhookUrl,
      },
    };

    await httpClient.sendRequest(subscribeRequest);
  },

  unsubscribeWebhook: async (
    formId: string,
    webhookUrl: string,
    authentication: AppConnectionValueForAuthProperty<typeof jotformAuth>
  ) => {
    const getWebhooksRequest: HttpRequest = {
      method: HttpMethod.GET,
      url: `${baseUrl(
        authentication.props.region
      )}/form/${formId}/webhooks`,
      headers: {
        APIKEY: authentication.props.apiKey,
      },
    };

    const response = await httpClient.sendRequest<{
      content: Record<string, string>;
    }>(getWebhooksRequest);
    const match = Object.entries(response.body.content).find(
      ([, url]) => url === webhookUrl
    );
    if (!match) {
      return;
    }
    const webhookId = match[0];

    const deleteRequest: HttpRequest = {
      method: HttpMethod.DELETE,
      url: `${baseUrl(
        authentication.props.region
      )}/form/${formId}/webhooks/${webhookId}`,
      headers: {
        APIKEY: authentication.props.apiKey,
      },
    };

    const deleteResponse = await httpClient.sendRequest(deleteRequest);
    return deleteResponse;
  },
};

function baseUrl(region: string): string {
  if (region === 'eu') {
    return 'https://eu-api.jotform.com';
  }
  if (region === 'hipaa') {
    return 'https://hipaa-api.jotform.com';
  }
  return 'https://api.jotform.com';
}

async function request<T>({
  method,
  path,
  apiKey,
  region,
  queryParams,
  body,
  form,
}: {
  method: HttpMethod;
  path: string;
  apiKey: string;
  region: string;
  queryParams?: Record<string, string>;
  body?: Record<string, unknown> | unknown[];
  form?: boolean;
}): Promise<T> {
  const response = await httpClient.sendRequest<{
    responseCode: number;
    message: string;
    content: T;
  }>({
    method,
    url: `${baseUrl(region)}${path}`,
    headers: {
      APIKEY: apiKey,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    queryParams,
    body,
  });
  if (response.body.responseCode >= 300) {
    throw new Error(
      `Jotform API error (${response.body.responseCode}): ${response.body.message}`
    );
  }
  return response.body.content;
}

async function getUserForms({
  apiKey,
  region,
}: {
  apiKey: string;
  region: string;
}): Promise<{ label: string; value: string }[]> {
  const forms = await request<JotformForm[]>({
    method: HttpMethod.GET,
    path: '/user/forms',
    apiKey,
    region,
    queryParams: { limit: '1000' },
  });
  return forms
    .filter((form) => form.status !== 'DELETED')
    .map((form) => ({
      label:
        form.status === 'ENABLED' ? form.title : `${form.title} (disabled)`,
      value: form.id,
    }));
}

export interface JotformForm {
  id: string;
  username: string;
  title: string;
  height: string;
  status: string;
  created_at: string;
  updated_at: string;
  last_submission: string;
  new: string;
  count: string;
  type: string;
  favorite: string;
  archived: string;
  url: string;
}

export interface WebhookInformation {
  jotformWebhook: string;
}
