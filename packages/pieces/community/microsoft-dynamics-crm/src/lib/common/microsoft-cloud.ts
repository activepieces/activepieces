import { OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';

const COMMERCIAL_LOGIN_HOST = 'login.microsoftonline.com';
const GOV_LOGIN_HOST = 'login.microsoftonline.us';

export const microsoftCloudProperty = Property.StaticDropdown({
  displayName: 'Cloud Environment',
  description: 'Most organizations use Commercial.',
  display: 'cards',
  required: true,
  defaultValue: COMMERCIAL_LOGIN_HOST,
  options: {
    disabled: false,
    options: [
      { label: 'Commercial', value: COMMERCIAL_LOGIN_HOST, description: 'Global cloud, including GCC' },
      { label: 'US Government', value: GOV_LOGIN_HOST, description: 'GCC High and DoD' },
    ],
  },
});

function resolveCloudHost(cloudLoginHost: string | undefined | null): string {
  return cloudLoginHost ?? COMMERCIAL_LOGIN_HOST;
}

export function getMicrosoftCloudFromAuth(auth: OAuth2PropertyValue): string {
  const cloud = auth.props?.['cloud'];
  return resolveCloudHost(typeof cloud === 'string' ? cloud : undefined);
}
