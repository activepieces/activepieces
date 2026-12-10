/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-unnecessary-act */
/* eslint-disable jest-dom/prefer-to-have-text-content -- @testing-library/jest-dom is not a dependency of packages/web */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const reach = vi.hoisted(() => vi.fn());
const refusedCode = vi.hoisted(() => ({ value: null as string | null }));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('sonner', () => ({ toast: { error: () => undefined } }));
vi.mock('@/lib/api', () => ({
  api: {
    isApError: (_error: unknown, code: string) => refusedCode.value === code,
  },
}));
vi.mock('@/app/components/project-settings/mcp-server/utils/mcp-api', () => ({
  mcpApi: { reach },
}));

const OTHER_PROJECT = 'abcdefghijklmnopqrstu';
vi.mock('@/features/projects', () => ({
  projectCollectionUtils: {
    useAll: () => ({
      data: ['project-1', 'project-2', OTHER_PROJECT].map((id) => ({ id })),
    }),
  },
}));

const { McpReachGuard } = await import(
  '@/app/routes/mcp-server/mcp-reach-guard'
);

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function Where() {
  const location = useLocation();
  return <>{`mcp page ${location.pathname}${location.search}`}</>;
}

async function renderGuard(entry = '/projects/project-1/mcp-server') {
  const queryClient = new QueryClient();
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[entry]}>
          <Routes>
            {[
              '/projects/:projectId/mcp-server',
              '/projects/:projectId/mcp-server/:tab',
            ].map((path) => (
              <Route
                key={path}
                path={path}
                element={
                  <McpReachGuard>
                    <Where />
                  </McpReachGuard>
                }
              />
            ))}
            <Route path="/404" element={<>not found</>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  reach.mockReset();
  refusedCode.value = null;
});

describe('McpReachGuard', () => {
  it('opens the page when reach fails, so a broken endpoint never locks anyone out', async () => {
    reach.mockRejectedValue(new Error('boom'));
    await renderGuard();
    expect(container.textContent).toBe(
      'mcp page /projects/project-1/mcp-server',
    );
  });

  it('sends a user the server refuses, such as an embedded user, to 404', async () => {
    refusedCode.value = 'AUTHORIZATION';
    reach.mockRejectedValue(new Error('forbidden'));
    await renderGuard();
    expect(container.textContent).toBe('not found');
  });

  it('sends a user who reaches no project to 404', async () => {
    reach.mockResolvedValue({ projectIds: [] });
    await renderGuard();
    expect(container.textContent).toBe('not found');
  });

  it('opens the page when the user reaches the current project', async () => {
    reach.mockResolvedValue({ projectIds: ['project-1'] });
    await renderGuard();
    expect(container.textContent).toBe(
      'mcp page /projects/project-1/mcp-server',
    );
  });

  it('moves to a reachable project when the current one has no MCP', async () => {
    reach.mockResolvedValue({ projectIds: ['project-2'] });
    await renderGuard('/projects/project-1/mcp-server/tools');
    expect(container.textContent).toBe(
      'mcp page /projects/project-2/mcp-server/tools',
    );
  });

  it('turns an old ?project= link into that project page', async () => {
    const other = OTHER_PROJECT;
    reach.mockResolvedValue({ projectIds: null });
    await renderGuard(
      `/projects/project-1/mcp-server/tools?project=${other}&segment=pieces`,
    );
    expect(container.textContent).toBe(
      `mcp page /projects/${other}/mcp-server/tools?segment=pieces`,
    );
  });

  it('ignores a ?project= id the user has no project for', async () => {
    reach.mockResolvedValue({ projectIds: null });
    await renderGuard(
      '/projects/project-1/mcp-server?project=zzzzzzzzzzzzzzzzzzzzz',
    );
    expect(container.textContent).toBe(
      'mcp page /projects/project-1/mcp-server',
    );
  });

  it('drops a ?project= value it cannot use and stays', async () => {
    reach.mockResolvedValue({ projectIds: ['project-1'] });
    await renderGuard('/projects/project-1/mcp-server?project=not-an-id');
    expect(container.textContent).toBe(
      'mcp page /projects/project-1/mcp-server',
    );
  });
});
