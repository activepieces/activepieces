import { t } from 'i18next';

import { AdminControl } from '@/lib/admin-control';

import { adminDocs } from './admin-docs';
import { AdminResource } from './admin-resources';

const docs = ({
  label,
  path,
  control,
}: {
  label: () => string;
  path: string;
  control?: AdminControl;
}): AdminResource => ({
  kind: 'doc',
  label,
  url: adminDocs.url(path),
  control,
});

export const adminPageResources = {
  projects: [
    docs({
      label: () => t('Projects guide'),
      path: 'admin-guide/guides/structure-projects',
    }),
  ],
  users: [
    docs({
      label: () => t('Users guide'),
      path: 'admin-guide/guides/permissions',
    }),
  ],
  roles: [
    docs({
      label: () => t('Users and roles guide'),
      path: 'admin-guide/guides/permissions',
    }),
  ],
  connections: [
    docs({
      label: () => t('Connections guide'),
      path: 'admin-guide/guides/connections',
    }),
  ],
  globalConnections: [
    docs({
      label: () => t('Global connections guide'),
      path: 'admin-guide/guides/global-connections',
    }),
  ],
  aiProviders: [
    docs({
      label: () => t('AI providers guide'),
      path: 'admin-guide/guides/setup-ai-providers',
    }),
  ],
  aiCapabilities: [
    docs({
      label: () => t('AI capabilities guide'),
      path: 'admin-guide/guides/ai-capabilities',
    }),
  ],
  aiTiers: [
    docs({
      label: () => t('AI tiers guide'),
      path: 'admin-guide/guides/ai-tiers',
    }),
  ],
  aiUsage: [
    docs({
      label: () => t('AI usage guide'),
      path: 'admin-guide/guides/ai-usage',
    }),
  ],
  pieces: [
    docs({
      label: () => t('Pieces guide'),
      path: 'admin-guide/guides/manage-pieces',
    }),
  ],
  pieceSets: [
    docs({
      label: () => t('Piece sets guide'),
      path: 'admin-guide/guides/manage-pieces',
    }),
  ],
  pieceSelector: [
    docs({
      label: () => t('Piece selector guide'),
      path: 'admin-guide/guides/manage-pieces#platform-level-management',
    }),
  ],
  templates: [
    docs({
      label: () => t('Templates guide'),
      path: 'admin-guide/guides/templates',
    }),
  ],
  general: [
    docs({
      label: () => t('General settings guide'),
      path: 'admin-guide/guides/general',
    }),
  ],
  usage: [
    docs({ label: () => t('Usage guide'), path: 'admin-guide/guides/usage' }),
  ],
  apiKeys: [
    docs({ label: () => t('API reference'), path: 'endpoints/overview' }),
  ],
  secretManagers: [
    docs({
      label: () => t('Secret managers guide'),
      path: 'admin-guide/guides/secret-managers/overview',
    }),
  ],
  auditLogs: [
    docs({
      label: () => t('Audit logs guide'),
      path: 'admin-guide/security/audit-logs/overview',
    }),
  ],
  eventStreaming: [
    docs({
      label: () => t('Event streaming guide'),
      path: 'admin-guide/guides/event-streaming',
    }),
  ],
  embedding: [
    docs({
      label: () => t('Embedding admin guide'),
      path: 'admin-guide/guides/embedding',
    }),
  ],
  sso: [
    docs({ label: () => t('SSO setup guide'), path: 'admin-guide/guides/sso' }),
    docs({
      label: () => t('SCIM provisioning'),
      path: 'admin-guide/guides/scim/overview',
    }),
  ],
  workers: [
    docs({
      label: () => t('Workers guide'),
      path: 'admin-guide/guides/workers',
    }),
  ],
  workerGroups: [
    docs({
      label: () => t('Worker groups guide'),
      path: 'install/configure-operate/worker-groups',
    }),
    docs({
      label: () => t('Start a worker'),
      path: 'install/configure-operate/separate-workers',
    }),
  ],
  health: [
    docs({ label: () => t('Health guide'), path: 'admin-guide/guides/health' }),
  ],
  triggers: [
    docs({
      label: () => t('Trigger health guide'),
      path: 'admin-guide/guides/trigger-health',
    }),
  ],
  mcp: [
    docs({ label: () => t('MCP server guide'), path: 'mcp/overview' }),
    docs({ label: () => t('MCP tools reference'), path: 'mcp/tools' }),
  ],
  configurations: [
    docs({
      label: () => t('Telemetry'),
      path: 'install/configure-operate/telemetry',
    }),
  ],
} satisfies Record<string, AdminResource[]>;
