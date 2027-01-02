import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const getSopAction = createAction({
  auth: quickSopAuth,
  name: 'get_sop',
  displayName: 'Get SOP',
  description: 'Gets a published SOP with all its steps.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description: 'Read one published SOP (standard operating procedure) with its numbered steps and details.',
    idempotent: true,
  },
  props: { sopId: quickSopProps.sopDropdown({ required: true, displayName: 'SOP' }) },
  async run({ auth, propsValue }) {
    return quickSopClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/v1/sops/${encodeURIComponent(propsValue.sopId ?? '')}`,
    });
  },
});
