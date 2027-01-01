import { createAction, Property } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { esignlyAuth } from '../auth';

export const getSigningRequest = createAction({
  auth: esignlyAuth,
  name: 'get_signing_request',
  displayName: 'Get Signing Request Status',
  description: 'Fetch live status, recipient signing progress, and audit metadata for an eSignly signing request.',
  props: {
    assignmentKey: Property.ShortText({ displayName: 'Assignment Key', required: true }),
  },
  async run({ auth, propsValue }) {
    const res = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: `https://acc.esignly.com/api/v1/api/signing-requests/${encodeURIComponent(propsValue.assignmentKey)}`,
      headers: { Authorization: `Bearer ${auth}`, 'X-Api-Key': String(auth) },
    });
    return res.body;
  },
});

export const listSigningRequests = createAction({
  auth: esignlyAuth,
  name: 'list_signing_requests',
  displayName: 'List Signing Requests',
  description: 'List recent eSignly signing requests and their completion statuses.',
  props: {},
  async run({ auth }) {
    const res = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: 'https://acc.esignly.com/api/v1/api/signing-requests',
      headers: { Authorization: `Bearer ${auth}`, 'X-Api-Key': String(auth) },
    });
    return res.body;
  },
});
