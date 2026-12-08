import { describe, expect, it, vi } from 'vitest';

import { cardMeta } from '@/app/routes/chat-with-ai/components/chat-ui/card-meta';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => values?.[name] ?? ''),
}));

describe('cardMeta.failedTitle', () => {
  it('turns an action that starts with a verb into a sentence, keeping app names as written', () => {
    expect(
      cardMeta.failedTitle('Add Row In Google Sheets', 'Google Sheets'),
    ).toBe("Couldn't add row in Google Sheets");
    expect(cardMeta.failedTitle('Send Slack Message', 'Slack')).toBe(
      "Couldn't send Slack message",
    );
    expect(cardMeta.failedTitle('Create HubSpot contact', 'HubSpot')).toBe(
      "Couldn't create HubSpot contact",
    );
  });

  it('says "run" before an action name that is not a verb', () => {
    expect(cardMeta.failedTitle('Custom API Call', 'Slack')).toBe(
      "Couldn't run Custom API Call",
    );
    expect(cardMeta.failedTitle('New Row', 'Google Sheets')).toBe(
      "Couldn't run New Row",
    );
    expect(cardMeta.failedTitle('Recap email')).toBe(
      "Couldn't run Recap email",
    );
  });

  it('does not put a raw action id in a sentence', () => {
    expect(cardMeta.failedTitle('gmail_send_email')).toBe(
      "Couldn't finish this step",
    );
  });
});
