import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { watchgooseAuth } from '../..';
import { checkDropdownProp, extractCheckUuid, sanitizeCheck, WatchgooseCheck, watchgooseRequest } from '../common/client';

export const resumeCheck = createAction({
  name: 'resume_check',
  auth: watchgooseAuth,
  displayName: 'Resume Check',
  description: 'Resume monitoring for a paused Watchgoose check.',
  props: {
    checkId: checkDropdownProp,
  },
  async run({ auth, propsValue }) {
    let uuid = /^[0-9a-fA-F-]{36}$/.test(propsValue.checkId) ? propsValue.checkId : undefined;
    if (!uuid) {
      const raw = await watchgooseRequest<WatchgooseCheck>({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: `/checks/${encodeURIComponent(propsValue.checkId)}`,
      });
      uuid = extractCheckUuid(raw);
    }
    if (!uuid) {
      throw new Error('Resuming a check requires a read-write Watchgoose API key (hcw_...).');
    }
    const updated = await watchgooseRequest<WatchgooseCheck>({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: `/checks/${uuid}/resume`,
      body: {},
    });
    return sanitizeCheck(updated);
  },
});
