import { httpClient } from '@activepieces/pieces-common';
import { createMockActionContext } from '@activepieces/pieces-framework';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateImageAction } from './generate-image';

vi.mock('@activepieces/pieces-common', async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  return {
    ...original,
    httpClient: { sendRequest: vi.fn() },
  };
});

const sendRequest = vi.mocked(httpClient.sendRequest);
const falModels = [{ value: 'fal-ai/recraft-v3', label: 'Recraft v3' }];
const imageSources = [
  { value: 'default', label: 'Platform default (fal.ai)' },
  { value: 'fal', label: 'fal.ai', models: falModels },
];
const providers = [{ provider: 'openai', name: 'OpenAI', keys: [{ id: 'key-1', name: 'Team' }], supportsImageGeneration: true }];

function serve({ sourcesFail = false }: { sourcesFail?: boolean } = {}) {
  sendRequest.mockImplementation(async (request: { url: string }) => {
    if (request.url.includes('v1/ai-tools/image-sources')) {
      if (sourcesFail) {
        throw new Error('404');
      }
      return { body: imageSources } as never;
    }
    if (request.url.includes('v1/ai-providers')) {
      return { body: providers } as never;
    }
    return { body: { requestId: 'request-1' } } as never;
  });
}

function executeBody(): Record<string, unknown> {
  const call = sendRequest.mock.calls.find(([request]) => request.url.includes('v1/ai/execute'));
  return call?.[0].body as Record<string, unknown>;
}

beforeEach(() => {
  sendRequest.mockReset();
  serve();
});

describe('Generate Image source', () => {
  it('a new step starts on the platform default', () => {
    expect(generateImageAction.props['provider'].defaultValue).toEqual({ source: 'default' });
  });

  it('lists the platform default and fal.ai before the keys', async () => {
    const state = await generateImageAction.props['provider'].options({}, createMockActionContext({ propsValue: {} }));

    expect(state.options.slice(0, 2)).toEqual([
      { label: 'Platform default (fal.ai)', value: { source: 'default' } },
      { label: 'fal.ai', value: { source: 'fal' } },
    ]);
  });

  it('still lists the keys when the server has no image sources', async () => {
    serve({ sourcesFail: true });

    const state = await generateImageAction.props['provider'].options({}, createMockActionContext({ propsValue: {} }));

    expect(state.options.every((option: { value: unknown }) => !('source' in (option.value as object)))).toBe(true);
  });

  it('turns the model off for the platform default and lists fal models for fal', async () => {
    const ctx = createMockActionContext({ propsValue: {} });

    const forDefault = await generateImageAction.props['model'].options({ provider: { source: 'default' } }, ctx);
    const forFal = await generateImageAction.props['model'].options({ provider: { source: 'fal' } }, ctx);

    expect(forDefault).toMatchObject({ disabled: true, options: [] });
    expect(forFal).toMatchObject({ disabled: false, options: falModels });
  });

  it('sends the platform default without a provider or model', async () => {
    await generateImageAction.run(createMockActionContext({ propsValue: { provider: { source: 'default' }, prompt: 'a fox' } }));

    expect(executeBody()).toMatchObject({ imageSource: 'default', prompt: 'a fox' });
    expect(executeBody()).not.toHaveProperty('provider');
    expect(executeBody()).not.toHaveProperty('modelId');
  });

  it('sends the picked fal model', async () => {
    await generateImageAction.run(createMockActionContext({ propsValue: { provider: { source: 'fal' }, model: 'fal-ai/recraft-v3', prompt: 'a fox' } }));

    expect(executeBody()).toMatchObject({ imageSource: 'fal', modelId: 'fal-ai/recraft-v3' });
  });

  it('an old step sends its provider and model as before', async () => {
    await generateImageAction.run(createMockActionContext({ propsValue: { provider: { provider: 'openai', configId: 'key-1' }, model: 'gpt-image-1', prompt: 'a fox' } }));

    expect(executeBody()).toMatchObject({ provider: 'openai', providerConfigId: 'key-1', modelId: 'gpt-image-1' });
    expect(executeBody()).not.toHaveProperty('imageSource');
  });
});
