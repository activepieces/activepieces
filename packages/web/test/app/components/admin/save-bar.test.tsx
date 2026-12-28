/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { act, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import { Link, RouterProvider, createMemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

import { SaveBar, useSaveBarGuard } from '@/app/components/admin/save-bar';

function Page({ dirty, saving }: { dirty: boolean; saving: boolean }) {
  const leaveGuard = useSaveBarGuard({ dirty, saving });
  return (
    <>
      <Link to="/elsewhere">{'Elsewhere'}</Link>
      <SaveBar dirty={dirty} saving={saving} leaveGuard={leaveGuard} />
    </>
  );
}

function leaveWhile(state: { dirty: boolean; saving: boolean }) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Page {...state} /> },
      { path: '/elsewhere', element: <div>{'Arrived'}</div> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByText('Elsewhere'));
}

type SaveBarGuard = ReturnType<typeof useSaveBarGuard>;

function leaveDuringSave() {
  const handles: { firstGuard?: SaveBarGuard; finishSave?: () => void } = {};
  function SavingPage() {
    const [saving, setSaving] = React.useState(true);
    const leaveGuard = useSaveBarGuard({ dirty: false, saving });
    handles.firstGuard ??= leaveGuard;
    handles.finishSave = () => setSaving(false);
    return (
      <>
        <Link to="/elsewhere">{'Elsewhere'}</Link>
        <SaveBar dirty={false} saving={saving} leaveGuard={leaveGuard} />
      </>
    );
  }
  const router = createMemoryRouter(
    [
      { path: '/', element: <SavingPage /> },
      { path: '/elsewhere', element: <div>{'Arrived'}</div> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByText('Elsewhere'));
  return handles;
}

describe('SaveBar leave guard', () => {
  it('warns that unsaved edits are discarded', async () => {
    leaveWhile({ dirty: true, saving: false });
    expect(
      await screen.findByRole('button', { name: /discard/i }),
    ).toBeTruthy();
    expect(screen.queryByText('Arrived')).toBeNull();
  });

  it('finishes a navigation made during the save, even from a handle captured before it', async () => {
    const handles = leaveDuringSave();
    expect(await screen.findByText('Leave while saving?')).toBeTruthy();
    act(() => {
      handles.firstGuard?.leaveIfWaiting();
    });
    act(() => {
      handles.finishSave?.();
    });
    expect(await screen.findByText('Arrived')).toBeTruthy();
  });
});
