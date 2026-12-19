const DOCS_URL = 'https://activepieces.com/docs';

const PAGE_DOCS: Record<string, string> = {
  '/automations': 'flows/building-flows',
  '/flows': 'flows/building-flows',
  '/runs': 'flows/debugging-runs',
  '/connections': 'admin-guide/guides/connections',
  '/variables': 'flows/project-variables',
  '/releases': 'admin-guide/guides/project-releases',
  '/approvals': 'flows/flow-approvals',
  '/tables': 'tables/overview',
  '/agents': 'agents/overview',
  '/mcp-server': 'mcp/overview',
  '/chat': 'ai/chat',
  '/templates': 'flows/template-library',
  '/platform': 'admin-guide/overview',
  '/platform/projects': 'admin-guide/guides/structure-projects',
  '/platform/users': 'admin-guide/guides/permissions',
  '/platform/connections': 'admin-guide/guides/connections',
  '/platform/connections/global': 'admin-guide/guides/global-connections',
  '/platform/ai': 'admin-guide/guides/setup-ai-providers',
  '/platform/ai/capabilities': 'admin-guide/guides/ai-capabilities',
  '/platform/ai/tiers': 'admin-guide/guides/ai-tiers',
  '/platform/ai/usage': 'admin-guide/guides/ai-usage',
  '/platform/mcp': 'admin-guide/guides/mcp-server',
  '/platform/pieces': 'admin-guide/guides/manage-pieces',
  '/platform/templates': 'admin-guide/guides/templates',
  '/platform/general': 'admin-guide/guides/general',
  '/platform/billing': 'admin-guide/guides/billing',
  '/platform/usage': 'admin-guide/guides/usage',
  '/platform/api-keys': 'admin-guide/guides/api-keys',
  '/platform/secret-managers': 'admin-guide/guides/secret-managers/overview',
  '/platform/audit-log': 'admin-guide/security/audit-logs/overview',
  '/platform/audit-log/streaming': 'admin-guide/guides/event-streaming',
  '/platform/embedding': 'admin-guide/guides/embedding',
  '/platform/sso': 'admin-guide/guides/sso',
  '/platform/workers': 'admin-guide/guides/workers',
  '/platform/workers/groups': 'install/configure-operate/worker-groups',
  '/platform/health': 'admin-guide/guides/health',
  '/platform/triggers': 'admin-guide/guides/trigger-health',
  '/platform/configurations': 'admin-guide/guides/configurations',
};

function urlFor({ pathname }: { pathname: string }): string {
  const path = pathname.replace(/^\/projects\/[^/]+/, '');
  const route = LONGEST_FIRST.find(
    (page) => path === page || path.startsWith(`${page}/`),
  );
  return route ? `${DOCS_URL}/${PAGE_DOCS[route]}` : DOCS_URL;
}

const LONGEST_FIRST = Object.keys(PAGE_DOCS).sort(
  (a, b) => b.length - a.length,
);

export const shellDocs = { urlFor, DOCS_URL };
