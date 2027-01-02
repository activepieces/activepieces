import {
  httpClient,
  HttpMethod,
  HttpRequest,
} from '@activepieces/pieces-common';
import { ClearoutAuthType } from './auth';

export type KeyValuePair = {
  [key: string]: string | boolean | object | undefined;
};

const clearoutAPI = async (
  api: string,
  auth: ClearoutAuthType,
  method: HttpMethod = HttpMethod.GET,
  body: KeyValuePair = {}
) => {
  const request: HttpRequest = {
    body: body,
    method: method,
    url: `${CLEAROUT_BASE_URL}/${api}`,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `${auth.apiKey}`,
    },
  };
  const response = await httpClient.sendRequest(request);

  if (response.status !== 200) {
    throw new Error(
      `Clearout API error: ${response.status} ${JSON.stringify(response.body)}`
    );
  }

  let data = [];
  data = response.body['data'];

  return {
    success: true,
    data: data,
  };
};

export async function getCredits(auth: ClearoutAuthType) {
  const api = 'email_verify/getcredits';
  return clearoutAPI(api, auth);
}

export async function instantVerify(
  auth: ClearoutAuthType,
  data: KeyValuePair
) {
  const api = 'email_verify/instant';
  return clearoutAPI(api, auth, HttpMethod.POST, data);
}

export const CLEAROUT_BASE_URL = 'https://api.clearout.io/v2';
