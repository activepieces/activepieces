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
    name: () => t('Members'),
    doc: 'guides/permissions',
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
    name: () => t('Apps'),
    doc: 'guides/manage-pieces',
  },
  {
    pattern: '/platform/templates',
    name: () => t('Templates'),
    unreadable: true,
  },
  {
    pattern: '/platform/ai/capabilities',
    name: () => t('AI'),
    doc: 'guides/ai-capabilities',
  },
  {
    pattern: '/platform/ai/tiers',
    name: () => t('AI'),
    doc: 'guides/ai-tiers',
  },
  {
    pattern: '/platform/ai/usage',
    name: () => t('AI'),
    doc: 'guides/ai-usage',
  },
  {
    pattern: '/platform/ai',
    name: () => t('AI'),
    doc: 'guides/setup-ai-providers',
  },
  {
    pattern: '/platform/sso',
    name: () => t('Sign-in'),
    doc: 'guides/sso',
  },
  {
    pattern: '/platform/secret-managers',
    name: () => t('Secret managers'),
    doc: 'guides/secret-managers/overview',
  },
  {
    pattern: '/platform/audit-log/streaming',
    name: () => t('Audit log'),
    doc: 'guides/event-streaming',
  },
  {
    pattern: '/platform/audit-log',
    name: () => t('Audit log'),
    doc: 'security/audit-logs/overview',
  },
  {
    pattern: '/platform/api-keys',
    name: () => t('API keys'),
    doc: 'guides/api-keys',
  },
  {
    pattern: '/platform/embedding',
    name: () => t('Embedding'),
    doc: 'guides/embedding',
  },
  {
    pattern: '/platform/mcp',
    name: () => t('MCP'),
    doc: 'guides/mcp-server',
  },
  {
    pattern: '/platform/health/workers',
    name: () => t('Workers'),
    doc: 'guides/workers',
  },
  {
    pattern: '/platform/health/triggers',
    name: () => t('Triggers'),
    unreadable: true,
  },
  {
    pattern: '/platform/workers',
    name: () => t('Worker groups'),
  },
  {
    pattern: '/platform/health',
    name: () => t('Health'),
    doc: 'guides/health',
  },
  {
    pattern: '/platform/general',
    name: () => t('General'),
    doc: 'guides/general',
  },
  {
    pattern: '/platform/billing',
    name: () => t('Billing'),
    doc: 'guides/billing',
  },
  {
    pattern: '/platform',
    name: () => t('Admin'),
  },
];

function match(pathname: string): AdminPageMatch | null {
  const page = PAGES.find(({ pattern }) =>
    matchPath({ path: pattern, end: false }, pathname),
  );
  return page === undefined ? null : toMatch(page);
}

function byDoc(doc: string): AdminPageMatch | null {
  const page = PAGES.find((entry) => entry.doc === doc.replace(DOCS, ''));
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
