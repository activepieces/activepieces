import { AIProviderName } from '@activepieces/core-utils';
import {
  AIProviderModelType,
  AIProviderWithoutSensitiveData,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { keyAbilities } from '@/app/routes/platform/setup/ai/providers-tab/key-ability-chips';

const keyOf = (
  provider: AIProviderName,
  config: AIProviderWithoutSensitiveData['config'] = {},
): AIProviderWithoutSensitiveData => ({
  id: 'key-1',
  name: 'Key',
  provider,
  config,
  enabledForChat: false,
  modelScope: 'all',
  modelIds: [],
  projectScope: 'all',
  projectIds: [],
  status: 'active',
  statusReason: null,
  statusUpdated: null,
});

describe('keyAbilities', () => {
  it('an openai key searches, makes images and embeds', () => {
    expect(keyAbilities.of(keyOf(AIProviderName.OPENAI))).toEqual([
      'webSearch',
      'images',
      'embeddings',
    ]);
  });

  it('an anthropic key only searches', () => {
    expect(keyAbilities.of(keyOf(AIProviderName.ANTHROPIC))).toEqual([
      'webSearch',
    ]);
  });

  it('a key limited to text models does not claim images', () => {
    const textOnly = {
      ...keyOf(AIProviderName.OPENAI),
      modelScope: 'selected' as const,
      modelIds: ['gpt-4o'],
    };
    expect(keyAbilities.of(textOnly)).not.toContain('images');
    expect(
      keyAbilities.of({ ...textOnly, modelIds: ['gpt-4o', 'gpt-image-1.5'] }),
    ).toContain('images');
    expect(
      keyAbilities.of({ ...textOnly, modelIds: ['gpt-4o', 'gpt-image-2'] }),
    ).toContain('images');
  });

  it('a litellm key embeds only once an embedding model is typed in', () => {
    const config = {
      baseUrl: 'https://llm.example.com',
      apiKeyHeader: 'Authorization',
      models: [],
    };
    expect(
      keyAbilities.of(keyOf(AIProviderName.LITELLM, config)),
    ).not.toContain('embeddings');
    expect(
      keyAbilities.of(
        keyOf(AIProviderName.LITELLM, {
          ...config,
          models: [
            {
              modelId: 'bge-small',
              modelName: 'BGE',
              modelType: AIProviderModelType.EMBEDDING,
            },
          ],
        }),
      ),
    ).toContain('embeddings');
    expect(keyAbilities.ofProvider(AIProviderName.LITELLM)).toContain(
      'embeddings',
    );
  });
});
