/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const { createMock } = vi.hoisted(() => ({ createMock: vi.fn() }));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/features/platform-admin', () => ({
  apiKeyApi: { create: createMock },
}));

vi.mock('@/components/custom/clipboard/copy-to-clipboard', () => ({
  CopyToClipboardInput: ({ textToCopy }: { textToCopy: string }) => (
    <span>{textToCopy}</span>
  ),
}));

const { NewApiKeyDialog } = await import(
  '@/app/routes/platform/security/api-keys/new-api-key-dialog'
);

it('reopening the dialog after Escape clears the old key', async () => {
  createMock.mockResolvedValue({
    id: 'key-1',
    displayName: 'CI key',
    value: 'sk-old-secret',
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewApiKeyDialog onCreate={() => undefined}>
        <button>open</button>
      </NewApiKeyDialog>
    </QueryClientProvider>,
  );

  fireEvent.click(screen.getByText('open'));
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'CI key' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create API key' }));
  await screen.findByText('sk-old-secret');

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByText('sk-old-secret')).toBeNull());

  fireEvent.click(screen.getByText('open'));
  await screen.findByRole('button', { name: 'Create API key' });
  expect(screen.queryByText('sk-old-secret')).toBeNull();
});
