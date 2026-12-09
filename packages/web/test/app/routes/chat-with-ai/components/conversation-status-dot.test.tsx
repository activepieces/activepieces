/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConversationStatusDot } from '@/app/routes/chat-with-ai/components/conversation-status-dot';

vi.mock('i18next', () => ({ t: (key: string) => key }));

afterEach(cleanup);

describe('ConversationStatusDot', () => {
  it.each([
    ['waiting', 'Needs you'],
    ['unread', 'New response'],
  ] as const)('labels the %s state as "%s"', (state, label) => {
    render(<ConversationStatusDot state={state} />);
    expect(screen.getByRole('img', { name: label })).toBeTruthy();
  });
});
