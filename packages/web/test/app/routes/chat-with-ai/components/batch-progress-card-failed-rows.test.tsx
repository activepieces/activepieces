/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-to-have-class, jest-dom/prefer-to-have-attribute -- @testing-library/jest-dom is not a dependency of packages/web */
import { BatchProgressData } from '@activepieces/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BatchProgressCard } from '@/app/routes/chat-with-ai/components/batch-progress-card';

vi.mock('i18next', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? '')),
}));
vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: { usePieceSummary: () => ({ summary: undefined }) },
}));

const reason =
  'Request failed with status code 429: You have exceeded the rate limit for this API key. Try again in 60 seconds.';

const progress: BatchProgressData = {
  label: 'Send email',
  total: 3,
  completed: 3,
  succeeded: 1,
  failed: 2,
  done: true,
  results: [
    { index: 0, success: true },
    { index: 1, success: false, error: reason },
    { index: 2, success: false, error: 'Invalid address' },
  ] as BatchProgressData['results'],
};

describe('BatchProgressCard failed rows', () => {
  it('opens a failed row to its full reason by tap or keyboard, one row at a time', () => {
    render(<BatchProgressCard progress={progress} animate={false} />);
    const [first, second] = screen.getAllByRole('button', { expanded: false });
    expect(screen.getByText(reason).className).toContain('truncate');

    fireEvent.click(first);

    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(reason).className).not.toContain('truncate');
    expect(second.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(first);
    expect(screen.getByText(reason).className).toContain('truncate');
  });
});
