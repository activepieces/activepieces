import { describe, expect, it, vi } from 'vitest';

import { cardMeta } from '@/app/routes/chat-with-ai/components/chat-ui/card-meta';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => values?.[name] ?? ''),
}));

describe('cardMeta.failedTitle', () => {
  it.each([
    ['Send Email', undefined, "Couldn't send email"],
    ['Add Row', 'Google Sheets', "Couldn't add row"],
    ['Send Email via Gmail', undefined, "Couldn't send email via Gmail"],
    [
      'Add Row To Google Sheets',
      'Google Sheets',
      "Couldn't add row to Google Sheets",
    ],
    [
      'Add Row In Google Sheets',
      'Google Sheets',
      "Couldn't add row in Google Sheets",
    ],
    ['Send Slack Message', 'Slack', "Couldn't send Slack message"],
    ['Create HubSpot Contact', 'HubSpot', "Couldn't create HubSpot contact"],
    [
      'Send Message To A Channel',
      'Slack',
      "Couldn't send message to a channel",
    ],
    ['Get API Key', undefined, "Couldn't get API key"],
    ['Calculate Total', undefined, "Couldn't calculate total"],
  ])(
    'reads an action display name (Title Case) as a sentence, keeping app names and acronyms: %s',
    (action, app, expected) => {
      expect(cardMeta.failedTitle(action, app)).toBe(expected);
    },
  );

  it.each([
    ['Send recap email to Ben', "Couldn't send recap email to Ben"],
    ['Send invoice to Acme', "Couldn't send invoice to Acme"],
    ['Send recap to Sarah', "Couldn't send recap to Sarah"],
    ['Create event on Monday', "Couldn't create event on Monday"],
    ['Post update to Slack', "Couldn't post update to Slack"],
    [
      'Invite Maria to the Notion workspace',
      "Couldn't invite Maria to the Notion workspace",
    ],
    ['Add row to Google Sheets', "Couldn't add row to Google Sheets"],
    ['Create HubSpot contact', "Couldn't create HubSpot contact"],
    ['Draft reply', "Couldn't draft reply"],
    ['SEND report', "Couldn't SEND report"],
  ])(
    'changes only the first letter of a model-written title (sentence case): %s',
    (action, expected) => {
      expect(cardMeta.failedTitle(action, 'Gmail')).toBe(expected);
    },
  );

  it('says "run" before an action name that is not a verb', () => {
    expect(cardMeta.failedTitle('Custom API Call')).toBe(
      "Couldn't run Custom API Call",
    );
    expect(cardMeta.failedTitle('New Row')).toBe("Couldn't run New Row");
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
