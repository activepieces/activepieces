/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ActionReceiptCard } from '@/app/routes/chat-with-ai/components/action-receipt-card';

vi.mock('i18next', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? '')),
}));
vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: { usePieceSummary: () => ({ summary: undefined }) },
}));

describe('ActionReceiptCard details', () => {
  it('names output fields in plain words and shows files by name', () => {
    render(
      <ActionReceiptCard
        receipt={{
          toolCallId: 'call-1',
          actionDisplayName: 'Send email',
          pieceName: 'gmail',
          status: 'success',
          timestamp: '2026-12-08T10:00:00.000Z',
          output: {
            threadId: 't-1',
            labelIds: ['INBOX', 'SENT'],
            attachments: [{ name: 'digest.pdf', size: 248000 }],
          },
        }}
      />,
    );

    fireEvent.click(screen.getByRole('button'));

    for (const text of ['Thread ID', 'Label IDs', 'digest.pdf']) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.queryByText('threadId')).toBeNull();
  });
});
