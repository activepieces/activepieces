/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReplyFailedLine } from '@/app/routes/chat-with-ai/components/reply-lines';

vi.mock('i18next', () => ({ t: (key: string) => key }));

afterEach(cleanup);

describe('ReplyFailedLine', () => {
  it('shows the full error text, wrapped and not truncated', () => {
    const message =
      'File "a.pdf" exceeds 10 MB limit. Remove it or attach a smaller file and send again.';
    render(<ReplyFailedLine message={message} onRetry={vi.fn()} />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(message);
    expect(alert.querySelector('.truncate')).toBeNull();
  });
});
