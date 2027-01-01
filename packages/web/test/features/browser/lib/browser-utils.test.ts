import { BrowserSessionState } from '@activepieces/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

import { browserUtils } from '@/features/browser/lib/browser-utils';
import { ChatUIMessage } from '@/features/chat/lib/chat-types';

const NOW = new Date('2026-01-01T00:00:00.000Z').getTime();

function inMs(ms: number): string {
  return new Date(NOW + ms).toISOString();
}

function assistantWith(parts: ChatUIMessage['parts']): ChatUIMessage {
  return { id: 'm1', role: 'assistant', parts };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('browserUtils.msUntilRefresh', () => {
  it('is false without an expiry', () => {
    expect(browserUtils.msUntilRefresh({ expiresAt: null })).toBe(false);
    expect(browserUtils.msUntilRefresh({ expiresAt: undefined })).toBe(false);
  });

  it('refreshes 30s before expiry', () => {
    expect(browserUtils.msUntilRefresh({ expiresAt: inMs(120_000) })).toBe(
      90_000,
    );
  });

  it('clamps to a 5s minimum', () => {
    expect(browserUtils.msUntilRefresh({ expiresAt: inMs(10_000) })).toBe(
      5_000,
    );
    expect(browserUtils.msUntilRefresh({ expiresAt: inMs(-60_000) })).toBe(
      5_000,
    );
  });

  it('clamps to a 10 minute maximum', () => {
    expect(browserUtils.msUntilRefresh({ expiresAt: inMs(3_600_000) })).toBe(
      600_000,
    );
  });
});

describe('browserUtils.isExpired', () => {
  it('is false without an expiry', () => {
    expect(browserUtils.isExpired({ expiresAt: null })).toBe(false);
  });

  it('compares the expiry with now', () => {
    expect(browserUtils.isExpired({ expiresAt: inMs(-1) })).toBe(true);
    expect(browserUtils.isExpired({ expiresAt: inMs(1_000) })).toBe(false);
  });
});

describe('browserUtils.isSecureUrl', () => {
  it('accepts https only', () => {
    expect(browserUtils.isSecureUrl({ url: 'https://example.com' })).toBe(true);
    expect(browserUtils.isSecureUrl({ url: 'http://example.com' })).toBe(false);
    expect(browserUtils.isSecureUrl({ url: 'javascript:alert(1)' })).toBe(
      false,
    );
  });
});

describe('browserUtils.errorMessage', () => {
  it('maps known keys', () => {
    expect(
      browserUtils.errorMessage({ key: 'browserProviderKeyRejected' }),
    ).toBe('browserProviderKeyRejected');
  });

  it('falls back for unknown or missing keys', () => {
    expect(browserUtils.errorMessage({ key: 'nope' })).toBe(
      'Something went wrong',
    );
    expect(browserUtils.errorMessage({ key: undefined })).toBe(
      'Something went wrong',
    );
  });
});

describe('browserUtils.hasBrowserToolPart', () => {
  it('is false for chats without browser tools', () => {
    expect(
      browserUtils.hasBrowserToolPart({
        messages: [
          assistantWith([
            { type: 'text', text: 'hi' },
            {
              type: 'dynamic-tool',
              toolName: 'ap_run_task',
              toolCallId: 'c1',
              state: 'input-available',
              input: {},
            },
          ]),
        ],
      }),
    ).toBe(false);
  });

  it('is true when a browser tool part exists', () => {
    expect(
      browserUtils.hasBrowserToolPart({
        messages: [
          assistantWith([
            {
              type: 'dynamic-tool',
              toolName: 'browser_navigate',
              toolCallId: 'c1',
              state: 'input-available',
              input: { url: 'https://example.com' },
            },
          ]),
        ],
      }),
    ).toBe(true);
  });
});

describe('browserUtils.sessionPollMs', () => {
  it('does not poll a streaming chat that never used a browser', () => {
    expect(
      browserUtils.sessionPollMs({
        isStreaming: true,
        hasBrowserActivity: false,
        state: undefined,
      }),
    ).toBe(false);
    expect(
      browserUtils.sessionPollMs({
        isStreaming: true,
        hasBrowserActivity: false,
        state: BrowserSessionState.ENDED,
      }),
    ).toBe(false);
  });

  it('polls fast while streaming once a browser tool was used', () => {
    expect(
      browserUtils.sessionPollMs({
        isStreaming: true,
        hasBrowserActivity: true,
        state: undefined,
      }),
    ).toBe(3_000);
  });

  it('polls fast while streaming with a running browser', () => {
    expect(
      browserUtils.sessionPollMs({
        isStreaming: true,
        hasBrowserActivity: false,
        state: BrowserSessionState.RUNNING,
      }),
    ).toBe(3_000);
  });

  it('polls slowly for a running browser when idle', () => {
    expect(
      browserUtils.sessionPollMs({
        isStreaming: false,
        hasBrowserActivity: true,
        state: BrowserSessionState.RUNNING,
      }),
    ).toBe(10_000);
  });

  it('stops when idle and not running', () => {
    expect(
      browserUtils.sessionPollMs({
        isStreaming: false,
        hasBrowserActivity: true,
        state: BrowserSessionState.ENDED,
      }),
    ).toBe(false);
  });
});
