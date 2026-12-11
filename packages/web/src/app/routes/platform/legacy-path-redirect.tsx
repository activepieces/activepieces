import { Navigate, useLocation } from 'react-router-dom';

export function LegacyPathRedirect() {
  const { pathname, search, hash } = useLocation();

  return (
    <Navigate
      to={{ pathname: toSettings(resolveLegacy(pathname)), search, hash }}
      replace
    />
  );
}

function resolveLegacy(pathname: string): string {
  const isRetired = LEGACY_PATHS.some(
    ({ from }) => pathname === from || pathname.startsWith(`${from}/`),
  );
  return isRetired ? resolve(pathname) : pathname;
}

function toSettings(pathname: string): string {
  const match = SETTINGS_PATHS.find(
    ({ from }) => pathname === from || pathname.startsWith(`${from}/`),
  );
  if (match === undefined) {
    return '/settings';
  }
  return `${match.to}${pathname.slice(match.from.length)}`;
}

function resolve(pathname: string): string {
  const match = LEGACY_PATHS.find(
    ({ from }) => pathname === from || pathname.startsWith(`${from}/`),
  );
  if (match === undefined) {
    return '/platform';
  }
  if (match.catchAll === true) {
    return match.to;
  }
  return `${match.to}${pathname.slice(match.from.length)}`;
}

const LEGACY_PATHS: LegacyPath[] = [
  { from: '/impact', to: '/platform/analytics' },
  { from: '/platform/setup/ai-capabilities', to: '/platform/ai/capabilities' },
  { from: '/platform/setup/general', to: '/platform/general' },
  { from: '/platform/setup/branding', to: '/platform/general' },
  { from: '/platform/setup/ai', to: '/platform/ai' },
  { from: '/platform/setup/mcp', to: '/platform/mcp' },
  { from: '/platform/setup/connections', to: '/platform/connections' },
  { from: '/platform/setup/pieces', to: '/platform/pieces' },
  { from: '/platform/setup/templates', to: '/platform/templates' },
  { from: '/platform/setup/billing', to: '/platform/billing' },
  { from: '/platform/setup/usage', to: '/platform/billing' },
  { from: '/platform/security/api-keys', to: '/platform/api-keys' },
  {
    from: '/platform/security/secret-managers',
    to: '/platform/secret-managers',
  },
  { from: '/platform/security/audit-logs', to: '/platform/audit-log' },
  { from: '/platform/security/embed', to: '/platform/embedding' },
  { from: '/platform/security/sso', to: '/platform/sso' },
  { from: '/platform/security/project-roles', to: '/platform/users/roles' },
  {
    from: '/platform/infrastructure/event-destinations',
    to: '/platform/audit-log/streaming',
  },
  { from: '/platform/infrastructure/workers', to: '/platform/workers' },
  { from: '/platform/infrastructure/health', to: '/platform/health' },
  {
    from: '/platform/infrastructure/triggers',
    to: '/platform/health/triggers',
  },
  {
    from: '/platform/infrastructure/configurations',
    to: '/platform/general',
  },
  { from: '/platform/setup', to: '/platform/ai', catchAll: true },
  { from: '/platform/security', to: '/platform/audit-log', catchAll: true },
  { from: '/platform/infrastructure', to: '/platform/health', catchAll: true },
];

const SETTINGS_PATHS: LegacyPath[] = [
  { from: '/platform/users', to: '/settings/org/people' },
  { from: '/platform/projects', to: '/settings/org/spaces' },
  { from: '/platform/pieces/piece-sets', to: '/settings/org/apps/sets' },
  { from: '/platform/pieces', to: '/settings/org/apps' },
  { from: '/platform/sso', to: '/settings/org/sign-in' },
  { from: '/platform/workers/groups', to: '/settings/system/worker-groups' },
  { from: '/platform/workers', to: '/settings/system/workers' },
  { from: '/platform/health', to: '/settings/system/health' },
  { from: '/platform/triggers', to: '/settings/system/health/triggers' },
  { from: '/platform/usage', to: '/settings/org/billing' },
  { from: '/platform/configurations', to: '/settings/org/general' },
  { from: '/platform/connections/global', to: '/settings/org/connections' },
  ...[
    'connections',
    'ai',
    'mcp',
    'templates',
    'general',
    'billing',
    'analytics',
    'api-keys',
    'secret-managers',
    'audit-log',
    'embedding',
  ].map((page) => ({
    from: `/platform/${page}`,
    to: `/settings/org/${page}`,
  })),
  { from: '/platform', to: '/settings/org' },
];

export const legacyPathUtils = { resolve, toSettings, resolveLegacy };

type LegacyPath = {
  from: string;
  to: string;
  catchAll?: boolean;
};
