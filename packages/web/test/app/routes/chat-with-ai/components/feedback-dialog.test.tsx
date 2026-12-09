/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { FeedbackDialog } from '@/app/routes/chat-with-ai/components/feedback-dialog';
import { chatApi } from '@/features/chat/lib/chat-api';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
vi.mock('@/features/chat/lib/chat-api', () => ({
  chatApi: { submitMessageFeedback: vi.fn() },
}));

afterEach(cleanup);

function Harness() {
  const [open, setOpen] = useState(true);
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <button onClick={() => setOpen(true)}>reopen</button>
      <FeedbackDialog
        open={open}
        onOpenChange={setOpen}
        conversationId="c1"
        messageIndex={1}
      />
    </QueryClientProvider>
  );
}

it('stays open and keeps the input when Escape is pressed while sending', async () => {
  vi.mocked(chatApi.submitMessageFeedback).mockReturnValueOnce(
    new Promise(() => undefined),
  );
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Slow or buggy' }));
  fireEvent.change(screen.getByLabelText('Tell us more (optional)'), {
    target: { value: 'It froze' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled'),
    ).toBe(true),
  );

  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByLabelText('Tell us more (optional)')).toHaveProperty(
    'value',
    'It froze',
  );
});

it('starts clean, with no old error, after it was closed', async () => {
  vi.mocked(chatApi.submitMessageFeedback).mockRejectedValueOnce(
    new Error('x'),
  );
  render(<Harness />);
  fireEvent.click(screen.getByRole('button', { name: 'Slow or buggy' }));
  fireEvent.change(screen.getByLabelText('Tell us more (optional)'), {
    target: { value: 'It froze' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  await screen.findByText("Couldn't submit feedback. Please try again.");

  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'reopen' }));

  const reason = screen.getByRole('button', { name: 'Slow or buggy' });
  expect(reason.getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByLabelText('Tell us more (optional)')).toHaveProperty(
    'value',
    '',
  );
  expect(screen.queryByText(/Couldn't submit/)).toBeNull();
});
