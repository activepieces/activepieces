import { t } from 'i18next';
import { matchPath } from 'react-router-dom';

import { AppLinkProvider } from '@/components/prompt-kit/app-link';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';
import { routesThatRequireProjectId } from '@/lib/route-utils';

export function ChatAppLinks({ children }: { children: React.ReactNode }) {
  return <AppLinkProvider value={HANDLERS}>{children}</AppLinkProvider>;
}

function label(route: string): string {
  const path = pathOf(route);
  const adminPage = adminPageUtils.match(path);
  if (adminPage) {
    return adminPage.name;
  }
  const inProject = path.replace(/^\/projects\/[^/]+/, '');
  const page = PAGES.find(({ pattern }) =>
    matchPath({ path: pattern, end: false }, inProject),
  );
  return page ? page.name() : t('Open page');
}

function pathOf(route: string): string {
  return route.split(/[?#]/)[0];
}

const PAGES: { pattern: string; name: () => string }[] = [
  { pattern: routesThatRequireProjectId.singleFlow, name: () => t('Flow') },
  { pattern: routesThatRequireProjectId.singleTable, name: () => t('Table') },
  { pattern: routesThatRequireProjectId.singleRun, name: () => t('Run') },
  {
    pattern: routesThatRequireProjectId.singleConnection,
    name: () => t('Connection'),
  },
  { pattern: routesThatRequireProjectId.singleAgent, name: () => t('Agent') },
  { pattern: routesThatRequireProjectId.flows, name: () => t('Flows') },
  { pattern: routesThatRequireProjectId.tables, name: () => t('Tables') },
  { pattern: routesThatRequireProjectId.runs, name: () => t('Runs') },
  {
    pattern: routesThatRequireProjectId.connections,
    name: () => t('Connections'),
  },
  {
    pattern: routesThatRequireProjectId.automations,
    name: () => t('Automations'),
  },
  { pattern: routesThatRequireProjectId.variables, name: () => t('Variables') },
  { pattern: routesThatRequireProjectId.releases, name: () => t('Releases') },
  { pattern: routesThatRequireProjectId.approvals, name: () => t('Approvals') },
  { pattern: routesThatRequireProjectId.settings, name: () => t('Settings') },
];

const HANDLERS = {
  open: ({ route, name }: { route: string; name: string }) =>
    chatPanelUtils.openBeside({ route, push: true, name }),
  label,
};

export const chatAppLinkUtils = {
  label,
};
