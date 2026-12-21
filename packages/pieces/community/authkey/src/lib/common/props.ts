import { Property } from '@activepieces/pieces-framework';

function countryCode<R extends boolean>({ required }: { required: R }) {
  return Property.ShortText({
    displayName: 'Country Code',
    description: 'Digits only, without "+". For example 91 for India, 1 for USA, 971 for UAE.',
    required,
    defaultValue: '91',
  });
}

function mobile<R extends boolean>({ required }: { required: R }) {
  return Property.ShortText({
    displayName: 'Mobile Number',
    description: 'Recipient number without the country code, for example 9876543210.',
    required,
  });
}

function senderId<R extends boolean>({ required, description }: { required: R; description: string }) {
  return Property.ShortText({
    displayName: 'Sender ID',
    description,
    required,
  });
}

export const authkeyProps = { countryCode, mobile, senderId };
