import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const createVerificationAction = createAction({
  auth: birdAuth,
  name: 'verify_verifications_create',
  displayName: 'Send Verification Code',
  description: 'Send a one-time code to an email address or phone number.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Send a passcode to verify an email address or phone number. Use an email address, phone number or both to start a verification and deliver a passcode. Keep the same original recipient set for later checks and channel fallback. This action sends a message and changes verification state.',
    idempotent: false,
  },
  props: {
    email: birdProps.verifyEmail({ required: false }),
    phoneNumber: birdProps.verifyPhoneNumber({ required: false }),
    channels: Property.StaticMultiSelectDropdown({
      displayName: 'Channels',
      description: 'Channels to try, in order. Leave empty to use your Verify settings.',
      required: false,
      options: {
        options: [
          { label: 'Email', value: 'email' },
          { label: 'SMS', value: 'sms' },
          { label: 'WhatsApp', value: 'whatsapp' },
          { label: 'Telegram', value: 'telegram' },
          { label: 'Voice', value: 'voice' },
        ],
      },
    }),
    codeLength: Property.Number({
      displayName: 'Code Length',
      description: 'Number of digits, from 4 to 8. Leave empty to use your Verify settings.',
      required: false,
      min: 4,
      max: 8,
      step: 1,
    }),
    language: Property.StaticDropdown({
      displayName: 'Language',
      description: 'Language of the message with the code. Leave empty to use your Verify settings.',
      required: false,
      options: {
        options: [
          { label: 'Chinese', value: 'zh' },
          { label: 'Dutch', value: 'nl' },
          { label: 'English', value: 'en' },
          { label: 'French', value: 'fr' },
          { label: 'German', value: 'de' },
          { label: 'Hindi', value: 'hi' },
          { label: 'Indonesian', value: 'id' },
          { label: 'Italian', value: 'it' },
          { label: 'Polish', value: 'pl' },
          { label: 'Portuguese', value: 'pt' },
          { label: 'Spanish', value: 'es' },
        ],
      },
    }),
    metadata: birdProps.metadata({ required: false }),
    idempotencyKey: birdProps.idempotencyKey({ required: false }),
  },
  outputSchema: birdOutputSchemas.verification,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/verify/verifications',
      headers: birdUtils.idempotencyHeaders({ key: propsValue.idempotencyKey }),
      body: {
        to: birdUtils.verificationRecipient({
          email: propsValue.email,
          phoneNumber: propsValue.phoneNumber,
        }),
        options: verificationOptions({
          channels: propsValue.channels,
          codeLength: propsValue.codeLength,
          language: propsValue.language,
        }),
        metadata: birdUtils.object(propsValue.metadata),
      },
    });
  },
});

function verificationOptions({
  channels,
  codeLength,
  language,
}: {
  channels: string[] | undefined;
  codeLength: number | undefined;
  language: string | undefined;
}): Record<string, unknown> | undefined {
  const options = {
    language: birdUtils.text(language),
    channels: channels && channels.length > 0 ? channels : undefined,
    code_length: codeLength ?? undefined,
  };
  return Object.values(options).some((value) => value !== undefined)
    ? options
    : undefined;
}
