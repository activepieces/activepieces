import { afterEach, describe, expect, it, vi } from 'vitest';
import { denserAiClient } from '../src/lib/common/client';

const auth = { chatbotId: 'bot-1', apiKey: 'super-secret-key' };

function mockFetch({ status, body }: { status: number; body: unknown }) {
  const fn = vi.fn().mockResolvedValue(
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function queryError({ status, body }: { status: number; body: unknown }): Promise<Error> {
  mockFetch({ status, body });
  try {
    await denserAiClient.query({ auth, question: 'hi' });
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error('expected an error');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('denserAiClient.query', () => {
  it('trims the pasted API key and chatbot ID before sending them', async () => {
    const fn = mockFetch({ status: 200, body: { statusCode: '200', answer: 'ok' } });
    await denserAiClient.query({ auth: { chatbotId: ' bot-1\n', apiKey: 'super-secret-key \n' }, question: 'hi' });
    const sent = JSON.parse(fn.mock.calls[0][1].body);
    expect(sent.chatbotId).toBe('bot-1');
    expect(sent.key).toBe('super-secret-key');
    const list = mockFetch({ status: 200, body: { success: true, data: { conversations: [], has_more: false, next_cursor: null } } });
    await denserAiClient.listConversations({ auth: { chatbotId: ' bot-1 ', apiKey: ' super-secret-key\n' }, filters: {} });
    expect(list.mock.calls[0][1].headers['x-api-key']).toBe('super-secret-key');
    expect(JSON.parse(list.mock.calls[0][1].body).chatbotId).toBe('bot-1');
  });

  it('returns normalized answer', async () => {
    mockFetch({ status: 200, body: { statusCode: '200', answer: 'ok', conversationId: 'c1', messageId: 'm1', passages: [{ source: 's', text: 't', score: 0.5 }] } });
    const result = await denserAiClient.query({ auth, question: 'hi' });
    expect(result).toEqual({ statusCode: '200', answer: 'ok', conversationId: 'c1', messageId: 'm1', passages: [{ source: 's', text: 't', score: 0.5 }] });
  });

  it('omits undefined optional fields', async () => {
    const fn = mockFetch({ status: 200, body: { statusCode: '200', answer: 'ok' } });
    await denserAiClient.query({ auth, question: 'hi', model: undefined, citation: false });
    const sent = JSON.parse(fn.mock.calls[0][1].body);
    expect(sent).toEqual({ question: 'hi', chatbotId: 'bot-1', key: 'super-secret-key', citation: false });
  });

  it.each([
    [200, { statusCode: '404', message: 'Chatbot not found' }, 'Denser.ai query failed (404): Chatbot not found'],
    [200, { statusCode: '429' }, 'Denser.ai query failed (429): plan query quota exceeded'],
    [400, { message: ['question should not be empty'] }, 'question should not be empty'],
    [401, { message: 'Invalid API Key' }, '(401)'],
    [403, { message: 'API disabled' }, 'API channel is turned off'],
    [500, 'boom', '(500)'],
  ])('maps status %s', async (status, body, expected) => {
    const error = await queryError({ status, body });
    expect(error.message).toContain(expected);
    expect(error.message).not.toContain('super-secret-key');
  });

  it('maps timeouts to may-have-applied', async () => {
    const timeout = new Error('timed out');
    timeout.name = 'TimeoutError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeout));
    await expect(denserAiClient.query({ auth, question: 'hi' })).rejects.toThrow(
      'Denser.ai query may still have been processed (and a query consumed)',
    );
  });
});

describe('denserAiClient.listConversations', () => {
  it('sends key in header and maps pagination', async () => {
    const fn = mockFetch({ status: 200, body: { success: true, data: { conversations: [{ id: 'c1', createdAt: '2026-11-01T00:00:00Z' }], pagination: { nextCursor: 'n', hasMore: true } } } });
    const result = await denserAiClient.listConversations({ auth, filters: { limit: 1, includeMessages: false } });
    const init = fn.mock.calls[0][1];
    expect(init.headers['x-api-key']).toBe('super-secret-key');
    expect(JSON.parse(init.body)).toEqual({ chatbotId: 'bot-1', limit: 1, includeMessages: true });
    expect(result.next_cursor).toBe('n');
    expect(result.has_more).toBe(true);
    expect(result.conversations[0].id).toBe('c1');
  });

  it('fills lastMessage from the history and drops the history when messages were not asked for', async () => {
    mockFetch({ status: 200, body: { success: true, data: { conversations: [{ id: 'c1', messages: [{ id: 'm1', role: 'user', content: 'hi', createdAt: '2026-11-01T00:00:00Z' }, { id: 'm2', role: 'assistant', content: 'hello', createdAt: '2026-11-01T00:00:01Z' }] }], pagination: {} } } });
    const result = await denserAiClient.listConversations({ auth, filters: { includeMessages: false } });
    expect(result.conversations[0].lastMessage).toEqual({ content: 'hello', role: 'assistant', createdAt: '2026-11-01T00:00:01Z' });
    expect(result.conversations[0].messages).toEqual([]);
  });

  it('keeps the history and the vendor lastMessage when messages were asked for', async () => {
    mockFetch({ status: 200, body: { success: true, data: { conversations: [{ id: 'c1', lastMessage: { role: 'user', content: 'last', createdAt: 't' }, messages: [{ id: 'm1', role: 'user', content: 'last', createdAt: 't' }] }], pagination: {} } } });
    const result = await denserAiClient.listConversations({ auth, filters: { includeMessages: true } });
    expect(result.conversations[0].lastMessage).toEqual({ content: 'last', role: 'user', createdAt: 't' });
    expect(result.conversations[0].messages).toHaveLength(1);
  });

  it('surfaces vendor error codes', async () => {
    mockFetch({ status: 403, body: { success: false, error: { code: 'CHANNEL_DISABLED', message: 'off' } } });
    await expect(denserAiClient.listConversations({ auth, filters: {} })).rejects.toThrow('CHANNEL_DISABLED: off');
  });
});

describe('secret handling and auth validate', () => {
  it('never puts the key in list or transport errors', async () => {
    mockFetch({ status: 401, body: { success: false, error: { code: 'INVALID_API_KEY', message: 'bad' } } });
    const listErr = await denserAiClient.listConversations({ auth, filters: {} }).catch((e: Error) => e);
    expect(String(listErr)).not.toContain('super-secret-key');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
    const netErr = await denserAiClient.query({ auth, question: 'hi' }).catch((e: Error) => e);
    expect(String(netErr)).toContain('could not reach Denser.ai');
    expect(String(netErr)).not.toContain('super-secret-key');
  });

  it('validate distinguishes 401 and 403 and only lists with limit 1', async () => {
    const { denserAiAuth } = await import('../src/lib/common/auth');
    const validate = denserAiAuth.validate;
    if (!validate) throw new Error('no validate');
    const validateArgs: Parameters<typeof validate>[0] = { auth, server: { apiUrl: '', publicUrl: '' } };
    const fn = mockFetch({ status: 401, body: { success: false, error: { code: 'INVALID_API_KEY', message: 'x' } } });
    const r401 = await validate(validateArgs);
    expect(fn.mock.calls[0][0]).toBe('https://denser.ai/api/v2/conversations/api');
    expect(JSON.parse(fn.mock.calls[0][1].body)).toMatchObject({ limit: 1, includeMessages: false });
    mockFetch({ status: 403, body: { success: false, error: { code: 'CHANNEL_DISABLED', message: 'x' } } });
    const r403 = await validate(validateArgs);
    expect(r401).toMatchObject({ valid: false, error: expect.stringContaining('Invalid API key') });
    expect(r403).toMatchObject({ valid: false, error: expect.stringContaining('turned off') });
  });
});
