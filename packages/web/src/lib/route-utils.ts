import { Permission } from '@activepieces/core-utils';

import { authenticationSession } from './authentication-session';

export const routesThatRequireProjectId = {
  home: '/home',
  homeAttention: '/home/attention',
  runs: '/runs',
  singleRun: '/runs/:runId',
  flows: '/flows',
  singleFlow: '/flows/:flowId',
  automations: '/automations',
  connections: '/connections',
  singleConnection: '/connections/:connectionId',
  variables: '/variables',
  singleAgent: '/agents/:agentId',
  singleAgentRuns: '/agents/:agentId/runs',
  tables: '/tables',
  singleTable: '/tables/:tableId',
  settings: '/settings',
  settingsSection: '/settings/:section',
  releases: '/releases',
  singleRelease: '/releases/:releaseId',
  approvals: '/approvals',
  mcp: '/mcp-server',
  mcpTab: '/mcp-server/:tab',
};

export const CHAT_ROUTE = '/chat';

const HOME_PERMISSIONS = [
  Permission.READ_FLOW,
  Permission.READ_RUN,
  Permission.READ_APP_CONNECTION,
];

export const canSeeHome = (checkAccess: (permission: Permission) => boolean) =>
  HOME_PERMISSIONS.some((permission) => checkAccess(permission));

export const determineDefaultRoute = ({
  checkAccess,
  chatEnabled,
  embedded = false,
}: {
  checkAccess: (permission: Permission) => boolean;
  chatEnabled?: boolean;
  embedded?: boolean;
}) => {
  const inProject = authenticationSession.getProjectId() !== null;
  if (!embedded && inProject && canSeeHome(checkAccess)) {
    return authenticationSession.appendProjectRoutePrefix('/home');
  }
  if (chatEnabled && !embedded) {
    return CHAT_ROUTE;
  }
  if (checkAccess(Permission.READ_FLOW)) {
    return authenticationSession.appendProjectRoutePrefix('/flows');
  }
  if (checkAccess(Permission.READ_TABLE)) {
    return authenticationSession.appendProjectRoutePrefix('/tables');
  }
  if (checkAccess(Permission.READ_RUN)) {
    return authenticationSession.appendProjectRoutePrefix('/runs');
  }
  return authenticationSession.appendProjectRoutePrefix('/settings');
};

export const TRIAL_KEY_QUERY_PARAM = 'licenseKey';
export const NEW_FLOW_QUERY_PARAM = 'newFlow';
export const NEW_TABLE_QUERY_PARAM = 'newTable';
