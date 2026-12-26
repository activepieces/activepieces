function serverUrl(baseUrl: string | undefined): string {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : DEFAULT_SERVER_URL;
}

function apiBaseUrl(baseUrl: string | undefined): string {
  return `${serverUrl(baseUrl)}/api/v1`;
}

const DEFAULT_SERVER_URL = 'https://winwith.conquerorapp.com';

export const conquerorUrl = {
  DEFAULT_SERVER_URL,
  serverUrl,
  apiBaseUrl,
};
