import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { BASE_URL_HINT, postizAuth } from '../common/auth';
import { postizApiCall, postizCommon, postizPath, requireText, withUtcOffset } from '../common';

export const findAvailableSlot = createAction({
  auth: postizAuth,
  name: 'find_available_slot',
  classification: 'READ',
  displayName: 'Find Available Slot',
  description:
    'Find the next available posting time slot for a connected channel',
  audience: 'both',
  aiMetadata: {
    description: 'Returns the next free posting time slot for a connected channel based on its posting schedule. Use before scheduling to pick a non-conflicting publish date for Schedule Post. Requires the channel integration id (resolve via List Channels). Idempotent — a read-only lookup.',
    idempotent: true,
  },
  outputSchema: {
    fields: [{ key: 'next_available_date', label: 'Next Available Date', format: 'datetime' }],
  },
  props: {
    integration: postizCommon.integrationDropdown,
  },
  async run(context) {
    const auth = context.auth;

    const response = await postizApiCall<{ date: string }>({
      auth,
      method: HttpMethod.GET,
      path: postizPath({ segments: ['find-slot', requireText({ value: context.propsValue.integration, label: 'Channel' })] }),
    });

    if (typeof response.body?.date !== 'string') {
      throw new Error(`Postiz did not return a free time. ${BASE_URL_HINT}`);
    }
    return {
      next_available_date: withUtcOffset({ value: response.body.date }),
    };
  },
});
