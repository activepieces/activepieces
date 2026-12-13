import { AIProviderName } from '@activepieces/core-utils';
import {
  AI_TOOL_SERVICES,
  AIProviderModelType,
  AIProviderWithoutSensitiveData,
  AiToolCapability,
} from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

import {
  AI_TOOL_CATALOG,
  aiCapabilitySources,
} from '@/app/routes/platform/setup/ai-capabilities/catalog';

const key = ({
  provider,
  projectScope,
}: {
  provider: AIProviderName;
  projectScope: 'all' | 'selected';
}): AIProviderWithoutSensitiveData => ({
  id: `${provider}-${projectScope}`,
  name: provider,
  provider,
  config: {},
  enabledForChat: true,
  modelScope: 'all',
  modelIds: [],
  projectScope,
  projectIds: [],
  status: 'active',
  statusReason: null,
  statusUpdated: null,
});

describe('Embeddings sources from typed models', () => {
  const litellm = ({
    modelType,
  }: {
    modelType: AIProviderModelType;
  }): AIProviderWithoutSensitiveData => ({
    ...key({ provider: AIProviderName.LITELLM, projectScope: 'all' }),
    config: {
      apiKeyHeader: 'Authorization',
      baseUrl: 'http://litellm:4000/v1',
      models: [{ modelId: 'm-1', modelName: 'm-1', modelType }],
    },
  });

  it('offers a LiteLLM key that has an embedding model', () => {
    const eligible = aiCapabilitySources.eligibleProviders({
      capability: AiToolCapability.EMBEDDINGS,
      providers: [litellm({ modelType: AIProviderModelType.EMBEDDING })],
    });

    expect(eligible).toHaveLength(1);
  });

  it('does not offer a LiteLLM key with only chat models', () => {
    const eligible = aiCapabilitySources.eligibleProviders({
      capability: AiToolCapability.EMBEDDINGS,
      providers: [litellm({ modelType: AIProviderModelType.TEXT })],
    });

    expect(eligible).toHaveLength(0);
  });
});

describe('the Embeddings capability', () => {
  it('is listed as AI-key only', () => {
    const row = AI_TOOL_CATALOG.find(
      (info) => info.capability === AiToolCapability.EMBEDDINGS,
    );
    expect(row?.providers).toEqual([]);
  });

  it('can be set to an all-projects key that embeds, not to one that cannot', () => {
    const eligible = aiCapabilitySources.eligibleProviders({
      capability: AiToolCapability.EMBEDDINGS,
      providers: [
        key({ provider: AIProviderName.OPENAI, projectScope: 'all' }),
        key({ provider: AIProviderName.ANTHROPIC, projectScope: 'all' }),
        key({ provider: AIProviderName.GOOGLE, projectScope: 'selected' }),
      ],
    });
    expect(eligible.map((provider) => provider.id)).toEqual(['openai-all']);
  });

  it('falls back to a Default AI key that embeds, even one limited to some projects, like the server', () => {
    expect(
      aiCapabilitySources.servesByDefault({
        capability: AiToolCapability.EMBEDDINGS,
        provider: key({
          provider: AIProviderName.OPENAI,
          projectScope: 'selected',
        }),
      }),
    ).toBe(true);
    expect(
      aiCapabilitySources.servesByDefault({
        capability: AiToolCapability.EMBEDDINGS,
        provider: key({
          provider: AIProviderName.ANTHROPIC,
          projectScope: 'all',
        }),
      }),
    ).toBe(false);
  });
});

describe('AI_TOOL_CATALOG', () => {
  it('lists every service from the shared spec under its own capability', () => {
    const listed = AI_TOOL_CATALOG.flatMap((info) =>
      info.providers.map((provider) => [
        provider.id,
        info.capability,
        provider.name,
      ]),
    );

    expect(listed).toEqual(
      expect.arrayContaining(
        Object.entries(AI_TOOL_SERVICES).map(([id, spec]) => [
          id,
          spec.capability,
          spec.name,
        ]),
      ),
    );
    expect(listed).toHaveLength(Object.keys(AI_TOOL_SERVICES).length);
  });
});
