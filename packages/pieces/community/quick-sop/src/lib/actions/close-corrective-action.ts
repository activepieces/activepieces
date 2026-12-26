import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';

export const closeCorrectiveActionAction = createAction({
  auth: quickSopAuth,
  name: 'close_corrective_action',
  displayName: 'Close Corrective Action',
  description: 'Closes a corrective action as fixed (needs a read and write key).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Close an open corrective action as fixed. Needs the action ID, a note on what was done and why there is no photo of the fix.',
    idempotent: true,
  },
  props: {
    actionId: Property.ShortText({
      displayName: 'Action ID',
      description: 'Use the Action ID from the "Problem Reported" trigger or the "Find Corrective Actions" action.',
      required: true,
    }),
    note: Property.LongText({ displayName: 'What Was Done', required: true }),
    noPhotoReason: Property.ShortText({
      displayName: 'Why There Is No Photo',
      description: 'Photos can only be added in the Quick SOP app, so say why there is none.',
      required: true,
      defaultValue: 'Closed from Activepieces',
    }),
  },
  async run({ auth, propsValue }) {
    return quickSopClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/v1/actions/${encodeURIComponent(propsValue.actionId)}/close`,
      body: { note: propsValue.note, noPhotoReason: propsValue.noPhotoReason },
    });
  },
});
