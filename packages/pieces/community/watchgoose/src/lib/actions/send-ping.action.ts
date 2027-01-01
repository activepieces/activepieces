import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { watchgooseAuth } from '../..';
import { checkDropdownProp, extractCheckUuid, WatchgooseCheck, WATCHGOOSE_PING_BASE, watchgooseRequest } from '../common/client';

export const sendPing = createAction({
  name: 'send_ping',
  auth: watchgooseAuth,
  displayName: 'Report Run / Send Ping',
  description: 'Send a start, success, fail, or log heartbeat signal to a Watchgoose check.',
  props: {
    checkId: checkDropdownProp,
    signal: Property.StaticDropdown({
      displayName: 'Signal',
      required: true,
      defaultValue: 'success',
      options: {
        options: [
          { label: 'Success', value: 'success' },
          { label: 'Start Timer (/start)', value: 'start' },
          { label: 'Failure (/fail)', value: 'fail' },
          { label: 'Diagnostic Log (/log)', value: 'log' },
        ],
      },
    }),
    logBody: Property.LongText({
      displayName: 'Diagnostic Log Message',
      description: 'Optional plain-text diagnostic summary (up to 10 KB, never include secrets).',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    let uuid = /^[0-9a-fA-F-]{36}$/.test(propsValue.checkId) ? propsValue.checkId : undefined;
    if (!uuid) {
      const check = await watchgooseRequest<WatchgooseCheck>({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: `/checks/${encodeURIComponent(propsValue.checkId)}`,
      });
      uuid = extractCheckUuid(check);
    }
    if (!uuid) {
      throw new Error('Could not resolve check UUID. Sending pings requires a read-write Watchgoose API key (hcw_...).');
    }
    const suffix = propsValue.signal === 'success' ? '' : `/${propsValue.signal}`;
    const response = await httpClient.sendRequest<string>({
      method: propsValue.logBody ? HttpMethod.POST : HttpMethod.GET,
      url: `${WATCHGOOSE_PING_BASE}/${uuid}${suffix}`,
      headers: propsValue.logBody ? { 'Content-Type': 'text/plain; charset=utf-8' } : undefined,
      body: propsValue.logBody ? propsValue.logBody.slice(0, 10000) : undefined,
    });
    return {
      ok: true,
      signal: propsValue.signal,
      status: response.status,
      response: response.body,
    };
  },
});
