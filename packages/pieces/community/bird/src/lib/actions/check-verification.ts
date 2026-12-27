import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const checkVerificationAction = createAction({
  auth: birdAuth,
  name: 'verify_verifications_check',
  displayName: 'Check Verification Code',
  description: 'Check the code the person entered.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Check the passcode for an email address or phone number. Supply the original recipient set and the received code as text, retaining leading zeroes. A successful HTTP request can return success:false for an incorrect code. Checking can consume an attempt or complete a verification.',
    idempotent: false,
  },
  props: {
    email: birdProps.verifyEmail({ required: false }),
    phoneNumber: birdProps.verifyPhoneNumber({ required: false }),
    code: Property.ShortText({
      displayName: 'Code',
      description: 'The code the person entered. Keep leading zeros.',
      required: true,
    }),
    idempotencyKey: birdProps.idempotencyKey({ required: false }),
  },
  outputSchema: birdOutputSchemas.verificationCheck,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/verify/verifications/check',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        to: birdUtils.verificationRecipient({
          email: propsValue.email,
          phoneNumber: propsValue.phoneNumber,
        }),
        code: propsValue.code,
      },
    });
  },
});
