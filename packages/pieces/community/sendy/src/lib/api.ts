import {
  httpClient,
  HttpMethod,
  HttpRequest,
} from '@activepieces/pieces-common';
import { SendyAuthType } from './auth';

export const sendyApi = {
  getBrands,
  getLists,
  subscribe,
  unsubscribe,
  deleteSubscriber,
  status,
  count,
  createCampaign,
};

async function getBrands({ auth }: { auth: SendyAuthType }) {
  return sendyPostAPI({ api: '/api/brands/get-brands.php', auth });
}

async function getLists({ auth, data = {} }: SendyCallParams) {
  return sendyPostAPI({ api: '/api/lists/get-lists.php', auth, body: data });
}

async function subscribe({ auth, data = {} }: SendyCallParams) {
  return sendyPostAPI({
    api: '/subscribe',
    auth,
    body: { ...data, boolean: 'true' },
  });
}

async function unsubscribe({ auth, data = {} }: SendyCallParams) {
  return sendyPostAPI({
    api: '/unsubscribe',
    auth,
    body: { ...data, boolean: 'true' },
  });
}

async function deleteSubscriber({ auth, data = {} }: SendyCallParams) {
  return sendyPostAPI({ api: '/api/subscribers/delete.php', auth, body: data });
}

async function status({ auth, data = {} }: SendyCallParams) {
  return sendyPostAPI({
    api: '/api/subscribers/subscription-status.php',
    auth,
    body: data,
  });
}

async function count({ auth, data = {} }: SendyCallParams) {
  const response = await sendyPostAPI({
    api: '/api/subscribers/active-subscriber-count.php',
    auth,
    body: data,
  });
  return {
    ...response,
    success: response.success || typeof response.text === 'number',
  };
}

async function createCampaign({ auth, data = {} }: SendyCallParams) {
  return sendyPostAPI({ api: '/api/campaigns/create.php', auth, body: data });
}

async function sendyPostAPI({
  api,
  auth,
  body = {},
}: {
  api: string;
  auth: SendyAuthType;
  body?: KeyValuePair;
}): Promise<SendyResult> {
  const { apiKey, domain, brandId } = auth.props;

  const request: HttpRequest = {
    method: HttpMethod.POST,
    url: `${domain.replace(/\/+$/, '')}${api}`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: {
      ...withoutBlankValues(body),
      api_key: apiKey,
      brand_id: brandId,
    },
    redactBodyInErrors: true,
  };
  const response = await httpClient.sendRequest<unknown>(request);
  return toSendyResult(response.body);
}

function toSendyResult(body: unknown): SendyResult {
  if (typeof body === 'object' && body !== null) {
    return { success: true, text: 'Success', data: Object.values(body) };
  }
  const text =
    typeof body === 'string' ||
    typeof body === 'number' ||
    typeof body === 'boolean'
      ? body
      : String(body);
  return { success: isSuccess(String(text)), text, data: [] };
}

function isSuccess(text: string) {
  const lowercase = text.trim().toLowerCase();
  return (
    EXACT_SUCCESS_TERMS.includes(lowercase) ||
    SUCCESS_TERMS.some((term) => lowercase.includes(term))
  );
}

function isBlank(value: string | boolean | null | undefined) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  );
}

function withoutBlankValues(body: KeyValuePair) {
  return Object.fromEntries(
    Object.entries(body).filter(([, value]) => !isBlank(value))
  );
}

const SUCCESS_TERMS = [
  'created',
  'scheduled',
  'subscribed',
  'unconfirmed',
  'bounced',
  'complained',
];

const EXACT_SUCCESS_TERMS = ['true', '1'];

type KeyValuePair = {
  [key: string]: string | boolean | null | undefined;
};

type SendyCallParams = { auth: SendyAuthType; data?: KeyValuePair };

type SendyResult = {
  success: boolean;
  text: string | number | boolean;
  data: unknown[];
};
