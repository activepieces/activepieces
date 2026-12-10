/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-to-have-attribute, jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { ActionPreviewEvent } from '@activepieces/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ActionPreviewCard } from '@/app/routes/chat-with-ai/components/action-preview-card';

vi.mock('i18next', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? '')),
}));
vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: {
    usePieceSummary: () => ({ summary: undefined }),
    usePiece: () => ({
      pieceModel: {
        actions: {
          send_email: { props: { receiver: { displayName: 'To' } } },
        },
      },
    }),
  },
}));

describe('ActionPreviewCard footer', () => {
  it('sends only the first decision', () => {
    const { onRun, onCancel } = renderCard({ actionDisplayName: 'Send email' });

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send email' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRun).not.toHaveBeenCalled();
  });

  it.each([
    ['Remove access', 'Remove access', 'destructive'],
    ['Remove member from project', 'Run', 'destructive'],
    ['Revoke access', 'Revoke access', 'destructive'],
    ['Delete: row', 'Run', 'destructive'],
    ['delete_row', 'Run', 'destructive'],
    ['Archive page', 'Archive page', 'default'],
    ['Send email', 'Send email', 'default'],
  ])('styles "%s" as %s', (title, label, variant) => {
    renderCard({ actionDisplayName: title });

    expect(
      screen.getByRole('button', { name: label }).getAttribute('data-variant'),
    ).toBe(variant);
  });

  it('keeps the destructive style on a batch verb and count', () => {
    renderCard({
      actionDisplayName: 'Delete row',
      isBatch: true,
      batchCount: 12,
    });

    expect(
      screen
        .getByRole('button', { name: 'Delete row (12)' })
        .getAttribute('data-variant'),
    ).toBe('destructive');
  });

  it.each([
    [12, 'Create row (12)'],
    [1, 'Create row'],
  ])('labels a batch of %s as "%s"', (batchCount, label) => {
    renderCard({
      actionDisplayName: 'Create row',
      isBatch: true,
      batchCount,
    });

    expect(screen.getByRole('button', { name: label })).toBeTruthy();
  });

  it('falls back to verb and count when the action name does not fit', () => {
    renderCard({
      actionDisplayName: 'Create row in the quarterly planning sheet',
      isBatch: true,
      batchCount: 12,
    });

    expect(screen.getByRole('button', { name: 'Create 12' })).toBeTruthy();
  });
});

describe('ActionPreviewCard values', () => {
  it('gives a long list value a keyboard-reachable Show more', () => {
    const height = vi
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(120);
    const client = vi
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(40);
    renderCard({
      input: {
        to: Array.from({ length: 30 }, (_, i) => `person${i}@acme.com`),
      },
    });
    height.mockRestore();
    client.mockRestore();

    const more = screen.getByRole('button', { name: 'Show more' });
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });

  it('lets every batch row be reached without a Show all toggle', () => {
    renderCard({
      actionDisplayName: 'Create row',
      isBatch: true,
      batchCount: 10,
      batchSamples: Array.from({ length: 10 }, (_, i) => ({
        name: `Row ${i}`,
      })),
    });

    expect(screen.queryByRole('button', { name: 'Show all' })).toBeNull();
    expect(
      screen.getAllByRole('row').some((row) => row.hasAttribute('inert')),
    ).toBe(false);
  });
});

describe('ActionPreviewCard fields', () => {
  it("names fields by the piece's own labels or in plain words, with file names and Yes/No values", () => {
    renderCard({
      input: {
        receiver: 'ben@acme.com',
        body_text: 'Hi Ben',
        attachments: [{ name: 'digest.pdf', size: 248000 }],
        draft: false,
      },
    });

    for (const text of ['To', 'Body text', 'Attachments', 'digest.pdf', 'No']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.queryByText('receiver')).toBeNull();
    expect(screen.queryByText(/size/)).toBeNull();
  });

  it('heads batch columns with plain labels', () => {
    renderCard({
      actionDisplayName: 'Create contact',
      isBatch: true,
      batchCount: 2,
      batchSamples: [{ first_name: 'Ada', vip: true }],
    });

    expect(
      screen.getByRole('columnheader', { name: 'First name' }),
    ).toBeTruthy();
    expect(screen.getByText('Yes')).toBeTruthy();
  });
});

function renderCard(overrides: Partial<ActionPreviewEvent>) {
  const onRun = vi.fn();
  const onCancel = vi.fn();
  render(
    <ActionPreviewCard
      preview={
        {
          toolCallId: 'call-1',
          pieceName: 'gmail',
          actionName: 'send_email',
          actionDisplayName: 'Send email',
          input: {},
          ...overrides,
        } as ActionPreviewEvent
      }
      onRun={onRun}
      onCancel={onCancel}
    />,
  );
  return { onRun, onCancel };
}
