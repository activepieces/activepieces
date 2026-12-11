/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-unnecessary-act */
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

const { useSaveBarGuard } = await import('@/app/components/admin/save-bar');

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let guard: ReturnType<typeof useSaveBarGuard>;

function Harness() {
  guard = useSaveBarGuard({ dirty: true, saving: true });
  return null;
}

describe('useSaveBarGuard reload', () => {
  const assign = vi.fn();
  const reload = vi.fn();

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal('location', { ...window.location, assign, reload });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    assign.mockReset();
    reload.mockReset();
  });

  it('loads the waiting destination instead of reloading the current page', async () => {
    const router = createMemoryRouter(
      [
        { path: '/platform/infra/configurations', element: <Harness /> },
        { path: '/settings/org/people', element: null },
      ],
      { initialEntries: ['/platform/infra/configurations'] },
    );
    await act(async () => {
      root.render(<RouterProvider router={router} />);
    });
    await act(async () => {
      await router.navigate('/settings/org/people?page=2');
    });

    act(() => guard.reload());

    expect(assign).toHaveBeenCalledWith('/settings/org/people?page=2');
    expect(reload).not.toHaveBeenCalled();
  });

  it('does nothing once the page was left during the save', async () => {
    const router = createMemoryRouter(
      [
        { path: '/platform/infra/configurations', element: <Harness /> },
        { path: '/settings/org/people', element: null },
      ],
      { initialEntries: ['/platform/infra/configurations'] },
    );
    await act(async () => {
      root.render(<RouterProvider router={router} />);
    });
    await act(async () => {
      await router.navigate('/settings/org/people');
    });
    const left = guard;
    await act(async () => {
      left.blocker.proceed?.();
    });

    act(() => left.reload());

    expect(assign).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});
