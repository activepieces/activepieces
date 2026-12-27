/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import {
  BrowserController,
  BrowserProvider,
  BrowserSessionState,
} from '@activepieces/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/browser/hooks/browser-hooks', () => ({
  browserQueries: {
    useViewer: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
  },
  browserMutations: {
    useSwitchController: () => ({
      mutate: vi.fn(),
      isPending: false,
      error: null,
    }),
    useCloseSession: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  },
}));

import { BrowserPanelBody } from '@/features/browser/components/browser-panel-body';

describe('BrowserPanelBody take over', () => {
  it('offers Take over when the agent lets people take over', () => {
    renderBody({ takeOverAllowed: true });

    expect(screen.getByRole('button', { name: 'Take over' })).toBeTruthy();
  });

  it('hides Take over when the agent does not let people take over', () => {
    renderBody({ takeOverAllowed: false });

    expect(screen.queryByRole('button', { name: 'Take over' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close browser' })).toBeTruthy();
  });
});

function renderBody({ takeOverAllowed }: { takeOverAllowed: boolean }) {
  render(
    <BrowserPanelBody
      conversationId="conv-1"
      status={{
        state: BrowserSessionState.RUNNING,
        provider: BrowserProvider.ANCHOR,
        controller: BrowserController.AGENT,
        handedBack: false,
        readOnlyPreview: true,
        idleDeadline: null,
        maxDeadline: '2030-01-01T00:00:00.000Z',
      }}
      helpRequested={false}
      takeOverAllowed={takeOverAllowed}
    />,
  );
}
