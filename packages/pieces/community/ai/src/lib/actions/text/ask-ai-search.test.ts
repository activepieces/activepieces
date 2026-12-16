import { httpClient } from '@activepieces/pieces-common';
import { createMockActionContext } from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askAI } from './ask-ai';

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  return {
    ...original,
    httpClient: { sendRequest: vi.fn() },
  };
});

const sendRequest = vi.mocked(httpClient.sendRequest);
const mistral = { provider: 'mistral', model: 'mistral-large', configId: 'config-1' };

function sentWebSearch(): unknown {
  const body = sendRequest.mock.calls[0][0].body as Record<string, unknown>;
  return body['webSearch'];
}

beforeEach(() => {
  sendRequest.mockReset();
  sendRequest.mockResolvedValue({ body: { requestId: 'request-1' } } as never);
});

describe('Ask AI search source', () => {
  it('sends the picked source and keeps include sources for a model with no search', async () => {
    await askAI.run(createMockActionContext({
      propsValue: { aiProviderModel: mistral, prompt: 'news?', webSearch: true, searchWith: 'service:tavily', webSearchOptions: { includeSources: true }, maxOutputTokens: 2000 },
    }));

    expect(sentWebSearch()).toEqual({ enabled: true, searchWith: 'service:tavily', options: { includeSources: true } });
  });

  it('an old step sends no source, as before', async () => {
    await askAI.run(createMockActionContext({
      propsValue: { aiProviderModel: mistral, prompt: 'news?', webSearch: true, webSearchOptions: { includeSources: true }, maxOutputTokens: 2000 },
    }));

    expect(sentWebSearch()).toEqual({ enabled: true, options: {} });
  });

  it('lists the sources from the server only when web search is on', async () => {
    const sources = [{ value: 'default', label: 'Platform default (Tavily)' }, { value: 'model', label: 'Model\'s own search' }];
    sendRequest.mockResolvedValue({ body: sources } as never);
    const ctx = createMockActionContext({ propsValue: {} });

    const off = await askAI.props['searchWith'].options({ webSearch: false }, ctx);
    const on = await askAI.props['searchWith'].options({ webSearch: true }, ctx);

    expect(off).toMatchObject({ disabled: true, options: [] });
    expect(on).toEqual({ disabled: false, options: sources });
    expect(sendRequest).toHaveBeenCalledTimes(1);
    expect(sendRequest.mock.calls[0][0].url).toContain('v1/ai-tools/search-sources');
  });

  it('shows a disabled picker when the server cannot list sources', async () => {
    sendRequest.mockRejectedValue(new Error('404'));

    const state = await askAI.props['searchWith'].options({ webSearch: true }, createMockActionContext({ propsValue: {} }));

    expect(state).toMatchObject({ disabled: true, options: [] });
  });
});
