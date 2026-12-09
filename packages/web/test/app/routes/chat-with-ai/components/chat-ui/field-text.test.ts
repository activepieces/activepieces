import { describe, expect, it, vi } from 'vitest';

import { fieldText } from '@/app/routes/chat-with-ai/components/chat-ui/field-text';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('fieldText.label', () => {
  it.each([
    ['body_text', 'Body text'],
    ['threadId', 'Thread ID'],
    ['first_name', 'First name'],
    ['labelIds', 'Label IDs'],
    ['body_html', 'Body HTML'],
    ['receiver', 'Receiver'],
    ['draft', 'Draft'],
    ['webhookURL', 'Webhook URL'],
    ['cc', 'CC'],
    ['Email', 'Email'],
  ])('turns %s into %s', (key, label) => {
    expect(fieldText.label({ key })).toBe(label);
  });

  it("prefers the piece's own property name", () => {
    expect(
      fieldText.label({ key: 'receiver', labels: { receiver: 'To' } }),
    ).toBe('To');
  });
});

describe('fieldText.value', () => {
  it('says Yes or No for booleans', () => {
    expect(fieldText.value(true)).toBe('Yes');
    expect(fieldText.value(false)).toBe('No');
  });

  it('shows attachments by file name, never as JSON', () => {
    expect(
      fieldText.value([
        { name: 'digest.pdf', size: 248000 },
        { fileName: 'notes.txt', url: 'https://example.com/notes.txt' },
      ]),
    ).toBe('digest.pdf, notes.txt');
    expect(fieldText.value({ filename: 'q3.csv', data: 'YmFzZTY0' })).toBe(
      'q3.csv',
    );
  });

  it('lists plain values and keeps text as written', () => {
    expect(fieldText.value(['INBOX', 'SENT'])).toBe('INBOX, SENT');
    expect(fieldText.value('Hi Ben')).toBe('Hi Ben');
    expect(fieldText.value(42)).toBe('42');
    expect(fieldText.value(null)).toBe('');
  });
});
