import { describe, expect, it } from 'vitest';

import { shellDocs } from '@/app/components/shell-docs';

const docs = (path: string) => `https://activepieces.com/docs/${path}`;

describe('shellDocs.urlFor', () => {
  it.each([
    ['/projects/p1/automations', docs('flows/building-flows')],
    ['/projects/p1/flows/f1', docs('flows/building-flows')],
    ['/projects/p1/runs', docs('flows/debugging-runs')],
    ['/projects/p1/runs/r1', docs('flows/debugging-runs')],
    ['/projects/p1/connections', docs('admin-guide/guides/connections')],
    ['/projects/p1/variables', docs('flows/project-variables')],
    ['/projects/p1/releases/r1', docs('admin-guide/guides/project-releases')],
    ['/projects/p1/approvals', docs('flows/flow-approvals')],
    ['/projects/p1/tables/t1', docs('tables/overview')],
    ['/projects/p1/agents/a1/runs', docs('agents/overview')],
    ['/projects/p1/mcp-server/tools', docs('mcp/overview')],
    ['/chat/c1', docs('ai/chat')],
    ['/templates', docs('flows/template-library')],
    ['/platform/projects', docs('admin-guide/guides/structure-projects')],
    ['/platform/users/roles', docs('admin-guide/guides/permissions')],
    [
      '/platform/connections/global',
      docs('admin-guide/guides/global-connections'),
    ],
    ['/platform/ai/usage/flows/f1', docs('admin-guide/guides/ai-usage')],
    ['/platform/sso/saml', docs('admin-guide/guides/sso')],
    [
      '/platform/audit-log/streaming/new',
      docs('admin-guide/guides/event-streaming'),
    ],
    [
      '/platform/workers/groups',
      docs('install/configure-operate/worker-groups'),
    ],
    ['/platform/analytics', docs('admin-guide/overview')],
  ])('sends %s to its docs page', (pathname, url) => {
    expect(shellDocs.urlFor({ pathname })).toBe(url);
  });

  it('matches whole path segments only', () => {
    expect(shellDocs.urlFor({ pathname: '/projects/p1/tablesx' })).toBe(
      shellDocs.DOCS_URL,
    );
  });

  it('falls back to the docs home for pages without their own docs', () => {
    expect(shellDocs.urlFor({ pathname: '/account-settings' })).toBe(
      shellDocs.DOCS_URL,
    );
  });
});
