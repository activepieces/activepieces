import { t } from 'i18next';
import { matchPath } from 'react-router-dom';

const DOCS = 'admin-guide/';

const PAGES: AdminPageEntry[] = [
  {
    pattern: '/platform/projects',
    name: () => t('Projects'),
    doc: 'guides/structure-projects',
  },
  {
    pattern: '/platform/users',
    name: () => t('Users'),
    doc: 'guides/permissions',
  },
  {
    pattern: '/platform/connections/global',
    name: () => t('Connections'),
    doc: 'guides/global-connections',
  },
  {
    pattern: '/platform/connections',
    name: () => t('Connections'),
    doc: 'guides/connections',
  },
  {
    pattern: '/platform/analytics',
    name: () => t('Analytics'),
    unreadable: true,
  },
  {
    pattern: '/platform/pieces',
    name: () => t('Pieces'),
    doc: 'guides/manage-pieces',
  },
  {
    pattern: '/platform/templates',
    name: () => t('Templates'),
    unreadable: true,
  },
  {
    pattern: '/platform/ai/capabilities',
    name: () => t('AI Center'),
    doc: 'guides/ai-capabilities',
  },
  {
    pattern: '/platform/ai/tiers',
    name: () => t('AI Center'),
    doc: 'guides/ai-tiers',
  },
  {
    pattern: '/platform/ai/usage',
    name: () => t('AI Center'),
    doc: 'guides/ai-usage',
  },
  {
    pattern: '/platform/ai',
    name: () => t('AI Center'),
    doc: 'guides/setup-ai-providers',
  },
  {
    pattern: '/platform/sso',
    name: () => t('Authentication'),
    doc: 'guides/sso',
  },
  {
    pattern: '/platform/secret-managers',
    name: () => t('Secret Managers'),
    doc: 'guides/secret-managers/overview',
  },
  {
    pattern: '/platform/audit-log/streaming',
    name: () => t('Audit Logs'),
    doc: 'guides/event-streaming',
  },
  {
    pattern: '/platform/audit-log',
    name: () => t('Audit Logs'),
    doc: 'security/audit-logs/overview',
  },
  {
    pattern: '/platform/api-keys',
    name: () => t('API Keys'),
    doc: 'guides/api-keys',
  },
  {
    pattern: '/platform/embedding',
    name: () => t('Embedding'),
    doc: 'guides/embedding',
  },
  {
    pattern: '/platform/mcp',
    name: () => t('MCP Server'),
    doc: 'guides/mcp-server',
  },
  {
    pattern: '/platform/workers',
    name: () => t('Workers'),
    doc: 'guides/workers',
  },
  {
    pattern: '/platform/health',
    name: () => t('Health'),
    doc: 'guides/health',
  },
  {
    pattern: '/platform/triggers',
    name: () => t('Triggers'),
    unreadable: true,
  },
  {
    pattern: '/platform/general',
    name: () => t('General'),
    doc: 'guides/general',
  },
  {
    pattern: '/platform/billing',
    name: () => t('Billing & subscription'),
    doc: 'guides/billing',
  },
  {
    pattern: '/platform/usage',
    name: () => t('Usage'),
    unreadable: true,
  },
  {
    pattern: '/platform/configurations',
    name: () => t('Configurations'),
    doc: 'guides/configurations',
  },
  {
    pattern: '/platform',
    name: () => t('Platform Admin'),
  },
];

function match(route: string): AdminPageMatch | null {
  const pathname = route.split(/[?#]/)[0].replace(/(.)\/+$/, '$1');
  const page = PAGES.find(({ pattern }) =>
    matchPath({ path: pattern, end: false }, pathname),
  );
  return page === undefined ? null : toMatch(page);
}

function byDoc(doc: string): AdminPageMatch | null {
  const wanted = doc.replace(DOCS, '');
  const page = PAGES.find((entry) => entry.doc === wanted);
  return page === undefined ? null : toMatch(page);
}

function toMatch(page: AdminPageEntry): AdminPageMatch {
  return {
    key: page.pattern.split('/').slice(0, 3).join('/'),
    name: page.name(),
    readable: page.unreadable !== true,
    ...(page.doc === undefined ? {} : { doc: `${DOCS}${page.doc}` }),
  };
}

export const adminPageUtils = { match, byDoc };

type AdminPageEntry = {
  pattern: string;
  name: () => string;
  doc?: string;
  unreadable?: true;
};

export type AdminPageMatch = {
  key: string;
  name: string;
  readable: boolean;
  doc?: string;
};
