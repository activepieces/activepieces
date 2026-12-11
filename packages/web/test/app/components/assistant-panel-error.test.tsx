// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document, testing-library/no-manual-cleanup -- @testing-library/jest-dom is not a dependency of packages/web and this setup has no auto cleanup */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AssistantPanelError } from '@/app/components/app-shell';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';

vi.mock('i18next', () => ({ t: (key: string) => key }));

afterEach(cleanup);

describe('AssistantPanelError', () => {
  it('offers to retry or close while the Assistant is open', () => {
    useAssistantPanel.setState({ open: true });
    const onRetry = vi.fn();
    const onClose = vi.fn();
    render(<AssistantPanelError onRetry={onRetry} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onRetry).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('shows nothing while the Assistant is closed', () => {
    useAssistantPanel.setState({ open: false });
    render(<AssistantPanelError onRetry={vi.fn()} onClose={vi.fn()} />);

    expect(screen.queryByRole('alert')).toBeNull();
  });
});
