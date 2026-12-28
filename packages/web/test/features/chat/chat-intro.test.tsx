/**
 * @vitest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import i18next from 'i18next';
import ICU from 'i18next-icu';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import translation from '../../../public/locales/en/translation.json';

import { ChatIntro } from '@/features/chat';

const FULL_GREETING = "Hi! I'm {botName} 👋 How can I help you today?";
const SHORT_GREETING = "Hi! I'm {botName} 👋";

describe('flow chat greeting', () => {
  beforeAll(async () => {
    await i18next.use(ICU).init({
      lng: 'ja',
      fallbackLng: 'en',
      keySeparator: false,
      nsSeparator: false,
      resources: {
        en: { translation },
        ja: {
          translation: {
            [FULL_GREETING]: 'こんにちは！{botName}です 👋 ご用件をどうぞ。',
            [SHORT_GREETING]: 'こんにちは！{botName}です 👋',
          },
        },
      },
    });
  });

  afterAll(async () => {
    await i18next.changeLanguage('en');
  });

  it('renders the greeting in the UI language with the bot name', () => {
    render(<ChatIntro chatUI={null} botName="Kiko" />);

    expect(
      screen.getByText('こんにちは！Kikoです 👋 ご用件をどうぞ。'),
    ).toBeTruthy();
    expect(screen.getByText('こんにちは！Kikoです 👋')).toBeTruthy();
  });

  it('ships both greetings as English source keys for Crowdin', () => {
    const en: Record<string, string> = translation;
    expect(en[FULL_GREETING]).toBe(FULL_GREETING);
    expect(en[SHORT_GREETING]).toBe(SHORT_GREETING);
  });
});
