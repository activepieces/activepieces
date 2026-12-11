import { t } from 'i18next';

const GROUPS = ['you', 'space', 'org', 'system'] as const;

const PAGES = [
  { id: 'profile', group: 'you', path: '/settings/you/profile' },
  { id: 'appearance', group: 'you', path: '/settings/you/appearance' },
  { id: 'assistant', group: 'you', path: '/settings/you/assistant' },
  { id: 'space-general', group: 'space', path: '/settings/space/general' },
  { id: 'space-members', group: 'space', path: '/settings/space/members' },
  { id: 'space-alerts', group: 'space', path: '/settings/space/alerts' },
  { id: 'space-apps', group: 'space', path: '/settings/space/apps' },
  { id: 'space-releases', group: 'space', path: '/settings/space/releases' },
  {
    id: 'space-ai-clients',
    group: 'space',
    path: '/settings/space/ai-clients',
  },
  {
    id: 'org-general',
    group: 'org',
    area: 'general',
    path: '/settings/org/general',
  },
  {
    id: 'org-people',
    group: 'org',
    area: 'people',
    path: '/settings/org/people',
  },
  {
    id: 'org-spaces',
    group: 'org',
    area: 'spaces',
    path: '/settings/org/spaces',
  },
  { id: 'org-apps', group: 'org', area: 'apps-ai', path: '/settings/org/apps' },
  {
    id: 'org-templates',
    group: 'org',
    area: 'apps-ai',
    path: '/settings/org/templates',
  },
  { id: 'org-ai', group: 'org', area: 'apps-ai', path: '/settings/org/ai' },
  { id: 'org-mcp', group: 'org', area: 'apps-ai', path: '/settings/org/mcp' },
  {
    id: 'org-connections',
    group: 'org',
    area: 'connections',
    path: '/settings/org/connections',
  },
  {
    id: 'org-sign-in',
    group: 'org',
    area: 'security',
    path: '/settings/org/sign-in',
  },
  {
    id: 'org-audit-log',
    group: 'org',
    area: 'security',
    path: '/settings/org/audit-log',
  },
  {
    id: 'org-secret-managers',
    group: 'org',
    area: 'security',
    path: '/settings/org/secret-managers',
  },
  {
    id: 'org-api-keys',
    group: 'org',
    area: 'developers',
    path: '/settings/org/api-keys',
  },
  {
    id: 'org-embedding',
    group: 'org',
    area: 'developers',
    path: '/settings/org/embedding',
  },
  {
    id: 'org-billing',
    group: 'org',
    area: 'billing',
    path: '/settings/org/billing',
  },
  {
    id: 'org-analytics',
    group: 'org',
    area: 'billing',
    path: '/settings/org/analytics',
  },
  {
    id: 'system-health',
    group: 'system',
    path: '/settings/system/health',
  },
  {
    id: 'system-worker-groups',
    group: 'system',
    path: '/settings/system/worker-groups',
  },
] as const satisfies readonly SettingsPageDef[];

const ORG_AREAS = [
  'general',
  'people',
  'spaces',
  'apps-ai',
  'connections',
  'security',
  'developers',
  'billing',
] as const;

const SETTINGS: readonly SettingDef[] = [
  { id: 'profile.photo', page: 'profile', label: () => t('Profile photo') },
  { id: 'profile.name', page: 'profile', label: () => t('Name') },
  { id: 'profile.email', page: 'profile', label: () => t('Email') },
  {
    id: 'appearance.theme',
    page: 'appearance',
    label: () => t('Theme'),
    keywords: 'dark light mode',
  },
  { id: 'appearance.language', page: 'appearance', label: () => t('Language') },
  {
    id: 'assistant.instructions',
    page: 'assistant',
    label: () => t('Personal instructions'),
    keywords: 'ai prompt',
  },
  {
    id: 'assistant.memory',
    page: 'assistant',
    label: () => t('Memory'),
    keywords: 'remember facts ai',
  },
  {
    id: 'assistant.import',
    page: 'assistant',
    label: () => t('Import memory from another AI'),
  },
  {
    id: 'space.name',
    page: 'space-general',
    label: () => t('Space name'),
    keywords: 'color project',
  },
  {
    id: 'space.approval',
    page: 'space-general',
    label: () => t('Publishing needs approval'),
    keywords: 'sensitive approvals publish',
  },
  {
    id: 'space.external-id',
    page: 'space-general',
    label: () => t('External ID'),
    keywords: 'embedding',
  },
  {
    id: 'space.concurrency',
    page: 'space-general',
    label: () => t('Max concurrent jobs'),
    keywords: 'rate limit',
  },
  {
    id: 'space.active-flows-limit',
    page: 'space-general',
    label: () => t('Active flows limit'),
  },
  {
    id: 'space.members',
    page: 'space-members',
    label: () => t('Members'),
    keywords: 'invite role people',
  },
  {
    id: 'space.alerts',
    page: 'space-alerts',
    label: () => t('Failure emails'),
    keywords: 'alerts notifications email',
  },
  {
    id: 'space.apps',
    page: 'space-apps',
    label: () => t('Apps'),
    keywords: 'pieces',
  },
  {
    id: 'space.git',
    page: 'space-releases',
    label: () => t('Git sync'),
    keywords: 'repository branch',
  },
  {
    id: 'space.releases',
    page: 'space-releases',
    label: () => t('Releases'),
    keywords: 'environments deploy',
  },
  {
    id: 'space.ai-clients',
    page: 'space-ai-clients',
    label: () => t('AI clients'),
    keywords: 'mcp claude cursor',
  },
  {
    id: 'org.general',
    page: 'org-general',
    label: () => t('Organization name and branding'),
    keywords: 'logo color telemetry defaults',
  },
  {
    id: 'org.people',
    page: 'org-people',
    label: () => t('People'),
    keywords: 'users members invite deactivate',
  },
  {
    id: 'org.roles',
    page: 'org-people',
    path: '/settings/org/people/roles',
    label: () => t('Roles'),
    keywords: 'permissions custom roles',
  },
  {
    id: 'org.spaces',
    page: 'org-spaces',
    label: () => t('Spaces'),
    keywords: 'projects',
  },
  {
    id: 'org.apps',
    page: 'org-apps',
    label: () => t('Apps'),
    keywords: 'pieces custom oauth',
  },
  {
    id: 'org.app-sets',
    page: 'org-apps',
    path: '/settings/org/apps/sets',
    label: () => t('App sets'),
    keywords: 'piece sets',
  },
  { id: 'org.templates', page: 'org-templates', label: () => t('Templates') },
  {
    id: 'org.ai',
    page: 'org-ai',
    label: () => t('AI providers'),
    keywords: 'openai anthropic gemini keys',
  },
  {
    id: 'org.ai-default-model',
    page: 'org-ai',
    label: () => t('Default chat model'),
    keywords: 'model gemini claude gpt',
  },
  {
    id: 'org.ai-tiers',
    page: 'org-ai',
    path: '/settings/org/ai/tiers',
    label: () => t('AI tiers'),
    keywords: 'model fallback',
  },
  {
    id: 'org.ai-capabilities',
    page: 'org-ai',
    path: '/settings/org/ai/capabilities',
    label: () => t('AI capabilities'),
    keywords: 'knowledge base',
  },
  {
    id: 'org.ai-usage',
    page: 'org-ai',
    path: '/settings/org/ai/usage',
    label: () => t('AI usage'),
    keywords: 'spend cost',
  },
  {
    id: 'org.mcp',
    page: 'org-mcp',
    label: () => t('MCP tools'),
    keywords: 'ai clients',
  },
  {
    id: 'org.mcp-activity',
    page: 'org-mcp',
    path: '/settings/org/mcp/activity',
    label: () => t('MCP activity'),
    keywords: 'ai clients claude cursor log',
  },
  {
    id: 'org.connections',
    page: 'org-connections',
    label: () => t('Shared connections'),
    keywords: 'global',
  },
  {
    id: 'org.sign-in',
    page: 'org-sign-in',
    label: () => t('Sign-in'),
    keywords: 'sso saml google domains password',
  },
  {
    id: 'org.audit-log',
    page: 'org-audit-log',
    label: () => t('Audit log'),
    keywords: 'events',
  },
  {
    id: 'org.streaming',
    page: 'org-audit-log',
    path: '/settings/org/audit-log/streaming',
    label: () => t('Event streaming'),
    keywords: 'audit destinations webhook opentelemetry',
  },
  {
    id: 'org.secret-managers',
    page: 'org-secret-managers',
    label: () => t('Secret managers'),
    keywords: 'vault',
  },
  { id: 'org.api-keys', page: 'org-api-keys', label: () => t('API keys') },
  {
    id: 'org.embedding',
    page: 'org-embedding',
    label: () => t('Embedding'),
    keywords: 'sdk signing keys domains',
  },
  {
    id: 'org.billing',
    page: 'org-billing',
    label: () => t('Plan and billing'),
    keywords: 'seats credits subscription usage',
  },
  {
    id: 'org.analytics',
    page: 'org-analytics',
    label: () => t('Analytics'),
    keywords: 'impact time saved',
  },
  {
    id: 'system.health',
    page: 'system-health',
    label: () => t('System health'),
    keywords: 'version disk ram cpu',
  },
  {
    id: 'system.workers',
    page: 'system-health',
    path: '/settings/system/health/workers',
    label: () => t('Workers'),
    keywords: 'machines sandboxes',
  },
  {
    id: 'system.runs',
    page: 'system-health',
    path: '/settings/system/health/runs',
    label: () => t('Runs health'),
    keywords: 'jobs success rate errors',
  },
  {
    id: 'system.queue',
    page: 'system-health',
    path: '/settings/system/health/queue',
    label: () => t('Queue'),
    keywords: 'jobs waiting stuck',
  },
  {
    id: 'system.triggers',
    page: 'system-health',
    path: '/settings/system/health/triggers',
    label: () => t('Triggers health'),
    keywords: 'polling webhooks',
  },
  {
    id: 'system.worker-groups',
    page: 'system-worker-groups',
    label: () => t('Worker groups'),
    keywords: 'machines dedicated',
  },
];

function pageLabel(id: SettingsPageId): string {
  switch (id) {
    case 'profile':
      return t('Profile');
    case 'appearance':
      return t('Appearance');
    case 'assistant':
      return t('Assistant');
    case 'space-general':
    case 'org-general':
      return t('General');
    case 'space-members':
      return t('Members');
    case 'space-alerts':
      return t('Alerts');
    case 'space-apps':
    case 'org-apps':
      return t('Apps');
    case 'space-releases':
      return t('Releases and Git sync');
    case 'space-ai-clients':
      return t('AI clients');
    case 'org-people':
      return t('People');
    case 'org-spaces':
      return t('Spaces');
    case 'org-templates':
      return t('Templates');
    case 'org-ai':
      return t('AI');
    case 'org-mcp':
      return t('MCP');
    case 'org-connections':
      return t('Connections');
    case 'org-sign-in':
      return t('Sign-in');
    case 'org-audit-log':
      return t('Audit log');
    case 'org-secret-managers':
      return t('Secret managers');
    case 'org-api-keys':
      return t('API keys');
    case 'org-embedding':
      return t('Embedding');
    case 'org-billing':
      return t('Billing');
    case 'org-analytics':
      return t('Analytics');
    case 'system-health':
      return t('Health');
    case 'system-worker-groups':
      return t('Worker groups');
  }
}

function areaLabel(area: OrgAreaId): string {
  switch (area) {
    case 'general':
      return t('General');
    case 'people':
      return t('People');
    case 'spaces':
      return t('Spaces');
    case 'apps-ai':
      return t('Apps and AI');
    case 'connections':
      return t('Connections');
    case 'security':
      return t('Security');
    case 'developers':
      return t('Developers');
    case 'billing':
      return t('Billing and usage');
  }
}

function page(id: SettingsPageId): SettingsPage | null {
  return PAGES.find((item) => item.id === id) ?? null;
}

function setting(id: string): SettingDef | null {
  return SETTINGS.find((item) => item.id === id) ?? null;
}

function pageForPath(pathname: string): SettingsPage | null {
  const matches = PAGES.filter(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`),
  );
  return matches.sort((a, b) => b.path.length - a.path.length)[0] ?? null;
}

export const settingsCatalog = {
  groups: GROUPS,
  pages: PAGES,
  orgAreas: ORG_AREAS,
  settings: SETTINGS,
  page,
  setting,
  pageLabel,
  areaLabel,
  pageForPath,
};

type SettingsPageDef = {
  id: string;
  group: SettingsGroupId;
  area?: string;
  path: string;
};

export type SettingsGroupId = (typeof GROUPS)[number];
export type SettingsPage = (typeof PAGES)[number];
export type SettingsPageId = SettingsPage['id'];
export type OrgAreaId = (typeof ORG_AREAS)[number];
export type SettingDef = {
  id: string;
  page: SettingsPageId;
  path?: string;
  label: () => string;
  keywords?: string;
};
