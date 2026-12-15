/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-to-have-attribute, jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { CardSkeleton } from '@/app/routes/chat-with-ai/components/card-skeletons';
import { AnyToolPart } from '@/features/chat/lib/chat-types';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: { usePieceSummary: () => ({ summary: undefined }) },
}));

afterEach(() => {
  vi.useRealTimers();
});

const part = (input: Record<string, unknown>): AnyToolPart => ({
  type: 'dynamic-tool',
  toolName: 'ap_execute_action',
  toolCallId: 'tc-1',
  state: 'input-available',
  input,
});
const skeleton = (input: Record<string, unknown>) => (
  <CardSkeleton
    cardKind="action-receipt"
    phase="pending"
    part={part(input)}
    description="Posting to Slack"
  />
);

it('keeps the card revealed when the app name arrives later', () => {
  vi.useFakeTimers();
  const { rerender } = render(skeleton({}));
  act(() => {
    vi.advanceTimersByTime(250);
  });
  expect(screen.getByRole('status')).toBeTruthy();

  rerender(skeleton({ pieceName: '@activepieces/piece-slack' }));
  expect(screen.getByRole('status')).toBeTruthy();
});

it('does not announce pending cards', () => {
  vi.useFakeTimers();
  render(skeleton({}));
  act(() => {
    vi.advanceTimersByTime(250);
  });
  expect(screen.getByRole('status').getAttribute('aria-live')).toBe('off');
});

it('announces failed cards', () => {
  render(
    <CardSkeleton
      cardKind="action-receipt"
      phase="failed"
      part={part({})}
      description={null}
    />,
  );
  expect(screen.getByRole('status').hasAttribute('aria-live')).toBe(false);
});

it('lets a failed step open its full reason without hovering', () => {
  const errorText =
    'The spreadsheet "Q3 leads" has no sheet named "Leads". Pick a sheet that exists and try again.';
  render(
    <CardSkeleton
      cardKind="action-receipt"
      phase="failed"
      part={{
        type: 'dynamic-tool',
        toolName: 'ap_execute_action',
        toolCallId: 'tc-1',
        input: { title: 'Insert row' },
        state: 'output-error',
        errorText,
      }}
      description={null}
    />,
  );

  fireEvent.click(screen.getByRole('button'));

  expect(screen.getAllByText(errorText).length).toBeGreaterThan(0);
  expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
});
