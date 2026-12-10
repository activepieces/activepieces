/**
 * @vitest-environment jsdom
 */
import { ApErrorParams, ErrorCode } from '@activepieces/core-utils';
import { ChatUIResponse } from '@activepieces/shared';
import { render, screen } from '@testing-library/react';
import i18next from 'i18next';
import ICU from 'i18next-icu';
import { initReactI18next } from 'react-i18next';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { ChatIntro, ChatMessageList } from '@/features/chat';

import translation from '../../../public/locales/en/translation.json';

vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ resolvedTheme: 'light' }),
}));

const OWNER_CHAT_UI: ChatUIResponse = {
  id: 'flow-1',
  title: 'Support',
  platformLogoUrl: '',
  platformName: 'Test',
  projectId: 'project-1',
  props: { botName: 'Kiko' },
};

describe('flow chat page copy', () => {
  beforeAll(async () => {
    await i18next
      .use(ICU)
      .use(initReactI18next)
      .init({
        lng: 'pseudo',
        fallbackLng: 'en',
        keySeparator: false,
        nsSeparator: false,
        resources: {
          en: { translation },
          pseudo: { translation: pseudoTranslation() },
        },
      });
  });

  afterAll(async () => {
    await i18next.changeLanguage('en');
  });

  it.each<ErrorBubbleCase>([
    {
      name: 'no response, owner view',
      chatUI: OWNER_CHAT_UI,
      error: { code: ErrorCode.NO_CHAT_RESPONSE, params: {} },
      expected:
        '«No response from the chatbot. Ensure that Respond on UI is in your flow.»',
    },
    {
      name: 'no response, visitor view',
      chatUI: null,
      error: { code: ErrorCode.NO_CHAT_RESPONSE, params: {} },
      expected:
        '«The chatbot is not responding. It seems there might be an issue with how this chat was set up. Please contact the person who shared this chat link with you for assistance.»',
    },
    {
      name: 'deleted flow',
      chatUI: null,
      error: {
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'flow', message: 'gone' },
      },
      expected: '«The chat flow you are trying to access no longer exists.»',
    },
    {
      name: 'validation',
      chatUI: null,
      error: { code: ErrorCode.VALIDATION, params: { message: 'too long' } },
      expected: '«Validation error: too long»',
    },
    {
      name: 'anything else',
      chatUI: null,
      error: {
        code: ErrorCode.FLOW_OPERATION_INVALID,
        params: { message: 'nope' },
      },
      expected: '«Something went wrong. Try again.»',
    },
  ])('translates the $name error bubble', ({ chatUI, error, expected }) => {
    const { container } = render(
      <ChatMessageList
        messages={[{ role: 'user', textContent: 'hello' }]}
        chatUI={chatUI}
        sendingError={error}
        isSending={false}
        flowId="flow-1"
        sendMessage={vi.fn()}
      />,
    );

    expect(container).toHaveTextContent(new RegExp(expected));
  });

  it('keeps the link to the flow inside the translated sentence', () => {
    render(
      <ChatMessageList
        messages={[{ role: 'user', textContent: 'hello' }]}
        chatUI={OWNER_CHAT_UI}
        sendingError={{ code: ErrorCode.NO_CHAT_RESPONSE, params: {} }}
        isSending={false}
        flowId="flow-1"
        sendMessage={vi.fn()}
      />,
    );

    expect(screen.getByRole('link', { name: 'your flow' })).toHaveAttribute(
      'href',
      '/projects/project-1/flows/flow-1',
    );
  });

  it('names the platform logo after the bot', () => {
    render(
      <ChatIntro
        chatUI={{
          ...OWNER_CHAT_UI,
          platformLogoUrl: 'https://x.test/logo.png',
        }}
        botName="Kiko"
      />,
    );

    expect(screen.getByAltText('Kiko')).toBeInTheDocument();
  });
});

function pseudoTranslation() {
  const en: Record<string, string> = translation;
  return Object.fromEntries(
    Object.entries(en).map(([key, value]) => [key, `«${value}»`]),
  );
}

type ErrorBubbleCase = {
  name: string;
  chatUI: ChatUIResponse | null;
  error: ApErrorParams;
  expected: string;
};
