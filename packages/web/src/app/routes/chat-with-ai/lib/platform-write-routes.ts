import { isObject } from '@activepieces/core-utils';
import { t } from 'i18next';

import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { platformApiPages } from '@/features/chat/lib/platform-api-pages';

const API_PREFIX = /^\/api\/v1/;

const PAGES: Record<string, string> = {
  'ai-providers': '/platform/ai',
  'ai-tools': '/platform/ai/capabilities',
  'api-keys': '/platform/api-keys',
  'event-destinations': '/platform/audit-log/streaming',
  'global-connections': '/platform/connections/global',
  'oauth-apps': '/platform/pieces',
  'personal-projects': '/platform/users/roles',
  'piece-sets': '/platform/pieces/piece-sets',
  pieces: '/platform/pieces',
  'platform-configurations': '/platform/configurations',
  'platform-model-tiers': '/platform/ai/tiers',
  platforms: '/platform/general',
  projects: '/platform/projects',
  'secret-managers': '/platform/secret-managers',
  'signing-keys': '/platform/embedding',
  'worker-groups': '/platform/workers/groups',
};

const ROUTES: WriteRoute[] = [
  {
    route: 'POST /platforms/:id',
    title: () => t('Update general settings'),
    verb: () => t('Save'),
  },
  {
    route: 'POST /platform-configurations',
    title: () => t('Update configurations'),
    verb: () => t('Save'),
  },
  { route: 'POST /projects', title: () => t('Create project') },
  { route: 'POST /projects/:id', title: () => t('Update project') },
  { route: 'DELETE /projects/:id', title: () => t('Delete project') },
  {
    route: 'POST /personal-projects/create-missing',
    title: () => t('Create missing personal projects'),
    verb: () => t('Create projects'),
  },
  {
    route: 'POST /ai-providers/:id',
    title: () => t('Update AI provider'),
    verb: () => t('Update provider'),
  },
  {
    route: 'POST /ai-providers/:id/recheck',
    title: () => t('Recheck AI provider'),
    verb: () => t('Recheck'),
  },
  {
    route: 'POST /ai-providers/:id/refresh-models',
    title: () => t('Refresh models'),
  },
  {
    route: 'DELETE /ai-providers/:id',
    title: () => t('Remove AI provider'),
    verb: () => t('Remove provider'),
  },
  { route: 'POST /platform-model-tiers', title: () => t('Create tier') },
  {
    route: 'POST /platform-model-tiers/reorder',
    title: () => t('Reorder tiers'),
    verb: () => t('Reorder'),
  },
  { route: 'POST /platform-model-tiers/:id', title: () => t('Update tier') },
  { route: 'DELETE /platform-model-tiers/:id', title: () => t('Delete tier') },
  {
    route: 'POST /ai-tools/:id',
    title: () => t('Update capability'),
    verb: () => t('Save'),
  },
  {
    route: 'DELETE /ai-tools/:id',
    title: () => t('Remove capability'),
    verb: () => t('Remove'),
  },
  {
    route: 'POST /piece-sets',
    title: () => t('Create piece set'),
    verb: () => t('Create set'),
  },
  {
    route: 'POST /piece-sets/:id/duplicate',
    title: () => t('Duplicate piece set'),
    verb: () => t('Duplicate'),
  },
  {
    route: 'POST /piece-sets/:id/projects',
    title: () => t('Assign piece set'),
    verb: () => t('Assign'),
  },
  {
    route: 'DELETE /piece-sets/:id/projects/:projectId',
    title: () => t('Unassign piece set'),
    verb: () => t('Unassign'),
  },
  {
    route: 'POST /piece-sets/:id',
    title: () => t('Update piece set'),
    verb: () => t('Update set'),
  },
  {
    route: 'DELETE /piece-sets/:id',
    title: () => t('Delete piece set'),
    verb: () => t('Delete set'),
  },
  { route: 'DELETE /pieces/:id', title: () => t('Delete piece') },
  {
    route: 'POST /global-connections/:id',
    title: () => t('Rename global connection'),
    verb: () => t('Rename'),
  },
  {
    route: 'DELETE /global-connections/:id',
    title: () => t('Delete global connection'),
    verb: () => t('Delete'),
  },
  {
    route: 'DELETE /api-keys/:id',
    title: () => t('Delete API key'),
    verb: () => t('Delete key'),
  },
  {
    route: 'DELETE /signing-keys/:id',
    title: () => t('Delete signing key'),
    verb: () => t('Delete key'),
  },
  {
    route: 'DELETE /oauth-apps/:id',
    title: () => t('Delete OAuth app'),
    verb: () => t('Delete app'),
  },
  {
    route: 'DELETE /event-destinations/:id',
    title: () => t('Delete destination'),
    verb: () => t('Delete'),
  },
  {
    route: 'DELETE /secret-managers/cache',
    title: () => t('Clear secret cache'),
    verb: () => t('Clear cache'),
  },
  {
    route: 'POST /worker-groups/assignments/projects',
    title: () => t('Assign worker group'),
    verb: () => t('Assign'),
  },
  {
    route: 'POST /worker-groups/assignments/flows',
    title: () => t('Assign worker group'),
    verb: () => t('Assign'),
  },
  {
    route: 'POST /worker-groups/assignments/move-all',
    title: () => t('Move all to worker group'),
    verb: () => t('Move all'),
  },
];

function literalMatches(route: WriteRoute, request: string): number {
  const [routeMethod, routePath] = route.route.split(' ');
  const [method, path] = request.split(' ');
  if (routeMethod !== method) return -1;
  const wanted = routePath.split('/');
  const actual = path.split('/');
  if (wanted.length !== actual.length) return -1;
  let literals = 0;
  for (let i = 0; i < wanted.length; i++) {
    if (wanted[i].startsWith(':')) continue;
    if (wanted[i] !== actual[i]) return -1;
    literals++;
  }
  return literals;
}

function match(input: unknown): PlatformWriteRoute {
  const method = isObject(input) ? input['method'] : undefined;
  const path = isObject(input) ? input['path'] : undefined;
  const request =
    typeof method === 'string' && typeof path === 'string'
      ? `${method.toUpperCase()} ${path.replace(API_PREFIX, '')}`
      : '';
  let best: WriteRoute | null = null;
  let bestLiterals = -1;
  for (const route of ROUTES) {
    const literals = request === '' ? -1 : literalMatches(route, request);
    if (literals > bestLiterals) {
      best = route;
      bestLiterals = literals;
    }
  }
  const title = best?.title() ?? t('Change a setting');
  const resultTitle = stringField({ input, key: 'title' }) ?? title;
  const page =
    (best && PAGES[best.route.split(' ')[1].split('/')[1]]) ??
    platformApiPages.of(path);
  return {
    matched: best !== null,
    title,
    resultTitle,
    doneTitle: stringField({ input, key: 'doneTitle' }) ?? resultTitle,
    label: best ? best.verb?.() ?? best.title() : t('Run'),
    page,
    meta: [t('Platform Admin'), page && adminPageUtils.match(page)?.name]
      .filter(Boolean)
      .join(' · '),
    targets: best ? targetsOf({ route: best, request }) : [],
    destructive: request.startsWith('DELETE '),
  };
}

function targetsOf({
  route,
  request,
}: {
  route: WriteRoute;
  request: string;
}): PlatformWriteTarget[] {
  const template = route.route.split(' ')[1].split('/');
  const actual = request.split(' ')[1].split('/');
  return template.flatMap((segment, index) =>
    segment.startsWith(':')
      ? [{ owner: template[index - 1], id: decoded(actual[index]) }]
      : [],
  );
}

function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment).replace(/[\p{Cc}\p{Cf}]/gu, '');
  } catch {
    return segment;
  }
}

function stringField({ input, key }: { input: unknown; key: string }) {
  const value = isObject(input) ? input[key] : undefined;
  return typeof value === 'string' && value !== '' ? value : null;
}

export const platformWriteRoutes = { match };

type WriteRoute = {
  route: string;
  title: () => string;
  verb?: () => string;
};

export type PlatformWriteRoute = {
  matched: boolean;
  title: string;
  resultTitle: string;
  doneTitle: string;
  label: string;
  page: string | null;
  meta: string;
  targets: PlatformWriteTarget[];
  destructive: boolean;
};

export type PlatformWriteTarget = { owner: string; id: string };
