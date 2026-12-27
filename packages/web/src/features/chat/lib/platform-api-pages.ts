const API_PREFIX = /^\/api\/v1/;

const PAGES: Array<[prefix: string, page: string]> = [
  ['/platform-billing', '/platform/billing'],
  ['/platform-configurations', '/platform/configurations'],
  ['/platforms', '/platform/general'],
  ['/personal-projects', '/platform/users/roles'],
  ['/projects', '/platform/projects'],
  ['/project-roles', '/platform/users/roles'],
  ['/users', '/platform/users'],
  ['/sso-providers', '/platform/sso'],
  ['/email-domains', '/platform/sso'],
  ['/ai-providers', '/platform/ai'],
  ['/platform-model-tiers', '/platform/ai/tiers'],
  ['/ai-tools', '/platform/ai/capabilities'],
  ['/ai-usage', '/platform/ai/usage'],
  ['/piece-sets', '/platform/pieces'],
  ['/pieces', '/platform/pieces'],
  ['/oauth-apps', '/platform/pieces'],
  ['/global-connections', '/platform/connections/global'],
  ['/platform-app-connections', '/platform/connections'],
  ['/api-keys', '/platform/api-keys'],
  ['/signing-keys', '/platform/embedding'],
  ['/embed-subdomain', '/platform/embedding'],
  ['/event-destinations', '/platform/audit-log/streaming'],
  ['/audit-events', '/platform/audit-log'],
  ['/secret-managers', '/platform/secret-managers'],
  ['/worker-groups', '/platform/workers'],
  ['/mcp-server', '/platform/mcp'],
];

function of(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  const rest = path.replace(API_PREFIX, '');
  const hit = PAGES.find(
    ([prefix]) => rest === prefix || rest.startsWith(`${prefix}/`),
  );
  return hit?.[1] ?? null;
}

export const platformApiPages = { of };

export const PLATFORM_TOOLS = {
  read: 'ap_platform_read',
  write: 'ap_platform_write',
};
