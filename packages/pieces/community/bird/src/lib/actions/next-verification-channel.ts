import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const nextVerificationChannelAction = createAction({
  auth: birdAuth,
  name: 'verify_verifications_next_channel',
  displayName: 'Resend Code on Next Channel',
  description: 'Resend the code using the next channel in your Verify settings, for example SMS after email.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Try the next configured delivery channel for a verification. Supply the same original recipient set to send the existing verification through its next configured channel. This sends a message and changes verification state; it does not create a new recipient set.',
    idempotent: false,
  },
  props: {
    email: birdProps.verifyEmail({ required: false }),
    phoneNumber: birdProps.verifyPhoneNumber({ required: false }),
    idempotencyKey: birdProps.idempotencyKey({ required: false }),
  },
  outputSchema: birdOutputSchemas.verification,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/verify/verifications/next-channel',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        to: birdUtils.verificationRecipient({
          email: propsValue.email,
          phoneNumber: propsValue.phoneNumber,
        }),
      },
    });
  },
});
