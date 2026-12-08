import { describe, expect, it, vi } from 'vitest';

import { cardMeta } from '@/app/routes/chat-with-ai/components/chat-ui/card-meta';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => values?.[name] ?? ''),
}));

describe('cardMeta.failedTitle', () => {
  it('keeps app names as written', () => {
    expect(
      cardMeta.failedTitle('Add Row In Google Sheets', 'Google Sheets'),
    ).toBe("Couldn't add row in Google Sheets");
    expect(cardMeta.failedTitle('Send Slack Message', 'Slack')).toBe(
      "Couldn't send Slack message",
    );
    expect(cardMeta.failedTitle('Update deal in HubSpot', 'HubSpot')).toBe(
      "Couldn't update deal in HubSpot",
    );
  });

  it('does not put a raw action id in a sentence', () => {
    expect(cardMeta.failedTitle('gmail_send_email')).toBe(
      "Couldn't finish this step",
    );
  });
});
