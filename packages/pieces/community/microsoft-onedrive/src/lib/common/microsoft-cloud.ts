import { OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';

const COMMERCIAL_LOGIN_HOST = 'login.microsoftonline.com';
const GOV_LOGIN_HOST = 'login.microsoftonline.us';
const DOD_LOGIN_HOST = 'login.microsoftonline.us:443';

const GRAPH_BASE_URLS: Record<string, string> = {
  [COMMERCIAL_LOGIN_HOST]: 'https://graph.microsoft.com',
  [GOV_LOGIN_HOST]: 'https://graph.microsoft.us',
  [DOD_LOGIN_HOST]: 'https://dod-graph.microsoft.us',
};

export const microsoftCloudProperty = Property.StaticDropdown({
  displayName: 'Cloud Environment',
  description: 'Select your Microsoft cloud environment.',
  required: true,
  defaultValue: COMMERCIAL_LOGIN_HOST,
  options: {
    disabled: false,
    options: [
      { label: 'Commercial (Global)', value: COMMERCIAL_LOGIN_HOST },
      { label: 'US Government (GCC High)', value: GOV_LOGIN_HOST },
      { label: 'US Government (DoD)', value: DOD_LOGIN_HOST },
    ],
  },
});

function resolveCloudHost(cloudLoginHost: string | undefined | null): string {
  return cloudLoginHost ?? COMMERCIAL_LOGIN_HOST;
}

export function getMicrosoftCloudFromAuth(auth: OAuth2PropertyValue): string {
  return resolveCloudHost(getCloudProp(auth));
}

export function getCloudProp(auth: { props?: Record<string, unknown> } | undefined): string | undefined {
  const cloud = auth?.props?.['cloud'];
  return typeof cloud === 'string' ? cloud : undefined;
}

export function getGraphBaseUrl(cloudLoginHost: string | undefined | null): string {
  const host = resolveCloudHost(cloudLoginHost);
  return GRAPH_BASE_URLS[host] ?? GRAPH_BASE_URLS[COMMERCIAL_LOGIN_HOST];
}
