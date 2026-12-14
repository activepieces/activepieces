import { afterEach, describe, expect, it, vi } from 'vitest';
import { listConversations } from '../src/lib/actions/list-conversations';
import { processInputText } from '../src/lib/actions/process-input-text';

const auth = { props: { chatbotId: 'bot-1', apiKey: 'k' } };

function runList({ propsValue }: { propsValue: Record<string, unknown> }) {
  return Reflect.apply(listConversations.run, listConversations, [{ auth, propsValue }]);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('list_conversations', () => {
  it('says Created After is in the future when Created Before is empty', async () => {
    const fn = vi.fn();
    vi.stubGlobal('fetch', fn);
    await expect(runList({ propsValue: { createdAfter: '2999-01-01T00:00:00Z' } })).rejects.toThrow(
      'Created After cannot be in the future.',
    );
    expect(fn).not.toHaveBeenCalled();
  });

  it('offers an API client type for conversations made through the API', async () => {
    const { listConversations } = await import('../src/lib/actions/list-conversations');
    const prop = listConversations.props['clientType'];
    const values = prop && 'options' in prop ? prop.options.options.map((o: { value: string }) => o.value) : [];
    expect(values).toContain('api');
  });

  it('rejects a range over 90 days before calling', async () => {
    const fn = vi.fn();
    vi.stubGlobal('fetch', fn);
    await expect(
      runList({ propsValue: { createdAfter: '2026-01-01T00:00:00Z', createdBefore: '2026-06-01T00:00:00Z' } }),
    ).rejects.toThrow('at most 90 days');
    expect(fn).not.toHaveBeenCalled();
  });

  it('sends an old Created After alone, since the 90-day limit applies only with Created Before', async () => {
    const fn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: { conversations: [], pagination: { nextCursor: null, hasMore: false } } })));
    vi.stubGlobal('fetch', fn);
    await runList({ propsValue: { createdAfter: '2025-01-01T00:00:00Z' } });
    expect(JSON.parse(fn.mock.calls[0][1].body)).toMatchObject({ createdAfter: '2025-01-01T00:00:00.000Z' });
  });

  it('rejects an out-of-range limit', async () => {
    vi.stubGlobal('fetch', vi.fn());
    await expect(runList({ propsValue: { limit: 101 } })).rejects.toThrow('1 to 100');
  });

  it('drops "any" filters and passes the cursor', async () => {
    const fn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: { conversations: [], pagination: { hasMore: false } } })));
    vi.stubGlobal('fetch', fn);
    await runList({ propsValue: { status: 'any', clientType: 'lead', cursor: 'abc', limit: 10 } });
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ chatbotId: 'bot-1', clientType: 'lead', cursor: 'abc', limit: 10, includeMessages: true });
  });
});

describe('processInputText', () => {
  it('keeps every old model value and leaves the model to the chatbot by default', () => {
    const model = processInputText.props['model'];
    expect(model.defaultValue).toBeUndefined();
    const values = 'options' in model && model.options && 'options' in model.options ? model.options.options.map((o) => o.value) : [];
    for (const v of ['gpt-3.5', 'gpt-4o-mini', 'gpt-4', 'gpt-4o', 'claude-3-5-sonnet', 'claude-3-5-haiku', 'claude-3-7-sonnet', 'claude', 'gpt', 'gemini']) {
      expect(values).toContain(v);
    }
    expect(processInputText.audience).toBe('human');
  });
});

describe('processInputText raw passthrough', () => {
  it('returns the vendor body unchanged, including extra fields and numeric statusCode', async () => {
    const vendor = { statusCode: 200, answer: 'hi', conversationId: 'c1', extraField: { nested: true } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(vendor))));
    const result = await Reflect.apply(processInputText.run, processInputText, [{ auth, propsValue: { question: 'q' } }]);
    expect(result).toEqual(vendor);
  });

  it('still throws on a 200 body with statusCode 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ statusCode: '404', message: 'Chatbot not found' }))));
    await expect(Reflect.apply(processInputText.run, processInputText, [{ auth, propsValue: { question: 'q' } }])).rejects.toThrow('(404)');
  });
});

describe('ask_chatbot context', () => {
  async function runAsk({ propsValue }: { propsValue: Record<string, unknown> }) {
    const { askChatbot } = await import('../src/lib/actions/ask-chatbot');
    const fn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ statusCode: '200', answer: 'ok' })));
    vi.stubGlobal('fetch', fn);
    await Reflect.apply(askChatbot.run, askChatbot, [{ auth, propsValue: { question: 'q', ...propsValue } }]);
    return JSON.parse(fn.mock.calls[0][1].body);
  }

  it('omits context when empty', async () => {
    expect((await runAsk({ propsValue: { context: [] } })).context).toBeUndefined();
    expect((await runAsk({ propsValue: { context: [{ role: '', content: '  ' }] } })).context).toBeUndefined();
  });

  it('sends filled rows and drops empty ones', async () => {
    const body = await runAsk({ propsValue: { context: [{ role: 'user', content: 'Hi' }, {}, { role: 'assistant', content: 'Hello' }] } });
    expect(body.context).toEqual([{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }]);
  });

  it('rejects an invalid role before calling', async () => {
    const { askChatbot } = await import('../src/lib/actions/ask-chatbot');
    const fn = vi.fn();
    vi.stubGlobal('fetch', fn);
    await expect(
      Reflect.apply(askChatbot.run, askChatbot, [{ auth, propsValue: { question: 'q', context: [{ role: 'system', content: 'x' }] } }]),
    ).rejects.toThrow('role must be');
    expect(fn).not.toHaveBeenCalled();
  });
});
