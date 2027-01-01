import { createAction, Property } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import { authkeyClient, AUTHKEY_2FA_VERIFY_URL } from '../common/client';
import { authkeyInput } from '../common/input';

export const verifyOtpAction = createAction({
  auth: authkeyAuth,
  name: 'verify_otp',
  classification: 'READ',
  displayName: 'Verify OTP',
  description: 'Check whether the code a user entered matches the OTP sent with Send OTP.',
  audience: 'both',
  aiMetadata: {
    description:
      'Verify a user-entered OTP against the LogID returned by Send OTP. Returns status true and "Valid OTP" when correct. Sends nothing and is safe to repeat.',
    idempotent: true,
  },
  props: {
    logid: Property.ShortText({
      displayName: 'LogID',
      description: 'The LogID returned by the Send OTP step.',
      required: true,
    }),
    otp: Property.ShortText({
      displayName: 'OTP Entered by User',
      description: 'The code the user typed in.',
      required: true,
    }),
    channel: Property.StaticDropdown<'SMS' | 'VOICE' | 'EMAIL', true>({
      displayName: 'Channel',
      description: 'The channel the OTP was sent on.',
      required: true,
      defaultValue: 'SMS',
      options: {
        disabled: false,
        options: [
          { label: 'SMS', value: 'SMS' },
          { label: 'Voice', value: 'VOICE' },
          { label: 'Email', value: 'EMAIL' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    return authkeyClient.get({
      apiKey: auth.secret_text,
      url: AUTHKEY_2FA_VERIFY_URL,
      query: {
        channel: authkeyInput.required({ value: propsValue.channel, label: 'Channel' }),
        otp: authkeyInput.required({ value: propsValue.otp, label: 'OTP Entered by User' }),
        logid: authkeyInput.required({ value: propsValue.logid, label: 'LogID' }),
      },
    });
  },
});
