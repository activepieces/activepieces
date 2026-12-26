import { AIProviderName } from '@activepieces/core-utils'
import { describe, expect, it } from 'vitest'
import { ACTIVEPIECES_CHAT_TIERS, AI_PROVIDER_CAPABILITIES, AIProviderModelType, aiProviderUtils, ALLOWED_CHAT_MODELS_BY_PROVIDER } from './ai-providers'

describe('AI_PROVIDER_CAPABILITIES', () => {
    it('has an entry for every provider', () => {
        for (const provider of Object.values(AIProviderName)) {
            expect(AI_PROVIDER_CAPABILITIES[provider]).toBeDefined()
        }
    })

    it('only the text-only vendors reject image generation', () => {
        const noImage = Object.values(AIProviderName).filter(
            (provider) => !AI_PROVIDER_CAPABILITIES[provider].supportsImageGeneration,
        )
        expect(noImage.sort()).toEqual([
            AIProviderName.ANTHROPIC,
            AIProviderName.MISTRAL,
            AIProviderName.XAI,
            AIProviderName.DEEPSEEK,
            AIProviderName.ZAI,
            AIProviderName.QWEN,
            AIProviderName.MINIMAX,
            AIProviderName.MOONSHOT,
            AIProviderName.META,
            AIProviderName.NVIDIA,
            AIProviderName.COHERE,
        ].sort())
    })

    it('supports embeddings for providers with built-in embedding models or typed models', () => {
        const embedding = Object.values(AIProviderName).filter((provider) => AI_PROVIDER_CAPABILITIES[provider].supportsEmbedding)
        expect(embedding.sort()).toEqual([
            AIProviderName.ACTIVEPIECES,
            AIProviderName.AZURE,
            AIProviderName.CLOUDFLARE_GATEWAY,
            AIProviderName.CUSTOM,
            AIProviderName.GOOGLE,
            AIProviderName.LITELLM,
            AIProviderName.OPENAI,
            AIProviderName.OPENROUTER,
            AIProviderName.VERCEL_GATEWAY,
        ].sort())
    })
})

describe('web search mode', () => {
    it('openai, anthropic and google search natively', () => {
        for (const provider of [AIProviderName.OPENAI, AIProviderName.ANTHROPIC, AIProviderName.GOOGLE]) {
            expect(AI_PROVIDER_CAPABILITIES[provider].webSearch).toBe('native')
        }
    })
})

describe('embeddingModelIds', () => {
    it('offers only the Cloudflare models the gateway can embed with', () => {
        const models = ['openai/text-embedding-3-small', 'workers-ai/@cf/baai/bge-base-en-v1.5', 'google-ai-studio/gemini-embedding-001']
            .map((modelId) => ({ modelId, modelName: modelId, modelType: AIProviderModelType.EMBEDDING }))
        expect(aiProviderUtils.embeddingModelIds({ provider: AIProviderName.CLOUDFLARE_GATEWAY, config: { accountId: 'a', gatewayId: 'g', models } })).toEqual(['openai/text-embedding-3-small'])
    })
})

describe('getCuratedChatModels', () => {
    it('is undefined for providers that pick a model through chat tiers', () => {
        expect(aiProviderUtils.getCuratedChatModels({ provider: AIProviderName.ACTIVEPIECES })).toBeUndefined()
        expect(aiProviderUtils.getCuratedChatModels({ provider: AIProviderName.OPENROUTER })).toBeUndefined()
        expect(aiProviderUtils.getCuratedChatModels({ provider: AIProviderName.BEDROCK })).toBeUndefined()
    })

    it('keeps the declared ids and order', () => {
        for (const provider of [AIProviderName.OPENAI, AIProviderName.ANTHROPIC, AIProviderName.GOOGLE]) {
            const curated = aiProviderUtils.getCuratedChatModels({ provider })
            expect(curated?.map((model) => model.id)).toEqual(ALLOWED_CHAT_MODELS_BY_PROVIDER[provider])
        }
    })

    it('labels every curated model with something other than its raw id', () => {
        for (const provider of [AIProviderName.OPENAI, AIProviderName.ANTHROPIC, AIProviderName.GOOGLE]) {
            for (const model of aiProviderUtils.getCuratedChatModels({ provider }) ?? []) {
                expect(model.label, `missing label for ${model.id}`).not.toBe(model.id)
            }
        }
    })

    it('never returns an empty list, so callers can treat a result as non-empty', () => {
        for (const provider of Object.values(AIProviderName)) {
            expect(aiProviderUtils.getCuratedChatModels({ provider })?.length ?? 1).toBeGreaterThan(0)
        }
    })
})

describe('isCuratedChatModelId', () => {
    it('accepts every tier id and every curated model id', () => {
        for (const tier of ACTIVEPIECES_CHAT_TIERS) {
            expect(aiProviderUtils.isCuratedChatModelId({ modelId: tier.id })).toBe(true)
        }
        for (const curatedIds of Object.values(ALLOWED_CHAT_MODELS_BY_PROVIDER)) {
            for (const id of curatedIds) {
                expect(aiProviderUtils.isCuratedChatModelId({ modelId: id })).toBe(true)
            }
        }
    })

    it('accepts the model every tier actually runs on, so bumping a tier cannot strand it outside the vocabulary', () => {
        for (const tier of ACTIVEPIECES_CHAT_TIERS) {
            expect(aiProviderUtils.isCuratedChatModelId({ modelId: tier.modelId }), tier.modelId).toBe(true)
        }
    })

    it('rejects anything outside that vocabulary', () => {
        expect(aiProviderUtils.isCuratedChatModelId({ modelId: 'gpt-9' })).toBe(false)
        expect(aiProviderUtils.isCuratedChatModelId({ modelId: '' })).toBe(false)
    })
})

describe('managed chat model vocabulary', () => {
    it('covers every tier model, so tier drift can never deny the model a tier runs on', () => {
        for (const tier of ACTIVEPIECES_CHAT_TIERS) {
            expect(aiProviderUtils.isManagedChatModelId({ modelId: tier.modelId }), tier.modelId).toBe(true)
        }
    })

    it('covers every id the managed allow-list declares', () => {
        for (const id of ALLOWED_CHAT_MODELS_BY_PROVIDER[AIProviderName.ACTIVEPIECES] ?? []) {
            expect(aiProviderUtils.isManagedChatModelId({ modelId: id }), id).toBe(true)
        }
    })

    it('rejects the models that reached managed credits during the 2026-09 incident', () => {
        for (const id of ['google/gemini-3.8-flash', 'openai/gpt-6-astra', 'openai/gpt-6-astra-pro', 'anthropic/claude-fable-5.1']) {
            expect(aiProviderUtils.isManagedChatModelId({ modelId: id }), id).toBe(false)
        }
    })

    it('rejects an empty or arbitrary string', () => {
        expect(aiProviderUtils.isManagedChatModelId({ modelId: '' })).toBe(false)
        expect(aiProviderUtils.isManagedChatModelId({ modelId: 'anything/at-all' })).toBe(false)
    })

    it('lists no duplicates, so an error message never repeats a model', () => {
        const ids = aiProviderUtils.managedChatModelIds()
        expect(ids).toEqual([...new Set(ids)])
    })
})

describe('canDisableReasoning', () => {
    it('is true for the models observed accepting a disable directive', () => {
        for (const id of ['anthropic/claude-haiku-4.5', 'anthropic/claude-sonnet-4.6', 'deepseek/deepseek-v4.1-flash']) {
            expect(aiProviderUtils.canDisableReasoning({ modelId: id }), id).toBe(true)
        }
    })

    it('is false for the reasoning-native models that rejected a disable directive', () => {
        for (const id of ['google/gemini-3.8-flash', 'openai/gpt-6-astra', 'openai/gpt-6-astra-pro', 'anthropic/claude-fable-5.1', 'minimax/minimax-m3', 'z-ai/glm-5.3']) {
            expect(aiProviderUtils.canDisableReasoning({ modelId: id }), id).toBe(false)
        }
    })

    it('is false for a managed model we have never observed accepting one', () => {
        expect(aiProviderUtils.canDisableReasoning({ modelId: 'google/gemini-3.7-flash' })).toBe(false)
        expect(aiProviderUtils.canDisableReasoning({ modelId: 'x-ai/grok-4.20' })).toBe(false)
    })
})

describe('tier native model ids', () => {
    it('names a model the native Anthropic list actually offers, so no tier resolves to an id that does not exist', () => {
        for (const tier of ACTIVEPIECES_CHAT_TIERS) {
            expect(aiProviderUtils.runnableChatModelIds({ provider: AIProviderName.ANTHROPIC }), tier.id).toContain(tier.nativeModelId)
        }
    })

    it('gives every tier a native id, so none falls back to an arbitrary model', () => {
        for (const tier of ACTIVEPIECES_CHAT_TIERS) {
            expect(tier.nativeModelId, tier.id).toBeTruthy()
        }
    })
})

describe('aiProviderUtils.isChatModelId', () => {
    const isChat = (modelId: string) => aiProviderUtils.isChatModelId({ modelId })

    it.each([
        'whisper-1',
        'canary-whisper',
        'tts-1',
        'tts-1-hd-1106',
        'gpt-4o-mini-tts',
        'gpt-4o-transcribe',
        'qwen-tts',
    ])('rejects %s, which speaks audio rather than chat', (modelId) => {
        expect(isChat(modelId)).toBe(false)
    })

    it.each([
        'text-embedding-3-small',
        'text-embedding-3-large',
        'text-embedding-v3',
        'gemini-embedding-001',
        'embedding-3',
        'bge-reranker-v2-m3',
    ])('rejects %s, which returns vectors the chat actions cannot read', (modelId) => {
        expect(isChat(modelId)).toBe(false)
    })

    it.each([
        'omni-moderation-latest',
        'text-moderation-stable',
        'sora-2',
        'sora',
        'codex-mini-latest',
        'computer-use-preview',
        'babbage-002',
        'davinci-002',
        'gpt-4o-realtime-preview',
        'gpt-4o-audio-preview',
        'glm-4-voice',
        'speech-01-turbo',
    ])('rejects %s, which needs an endpoint other than chat completion', (modelId) => {
        expect(isChat(modelId)).toBe(false)
    })

    it.each([
        'gpt-image-1',
        'gpt-image-2',
        'dall-e-3',
        'dall-e-2',
        'chatgpt-image-latest',
    ])('rejects %s, so an image model never lands in a text dropdown', (modelId) => {
        expect(isChat(modelId)).toBe(false)
    })

    it.each([
        'meta/llama-guard-4-12b',
        'nvidia/llama-3.1-nemoguard-8b-content-safety',
        'nvidia/nemotron-3.5-content-safety',
        'nvidia/nemotron-4-340b-reward',
        'nvidia/nemotron-parse',
        'nvidia/nvclip',
        'nvidia/ai-synthetic-video-detector',
        'nvidia/ising-calibration-1.5-31b',
        'google/deplot',
    ])('rejects %s, an NVIDIA catalogue model that classifies or parses rather than chats', (modelId) => {
        expect(isChat(modelId)).toBe(false)
    })

    it.each([
        'gpt-4o',
        'gpt-4.1-mini',
        'o3',
        'claude-sonnet-4-6',
        'gemini-2.5-pro',
        'deepseek-chat',
        'kimi-k2',
        'muse-spark-1.3',
        'nvidia/nemotron-3-super-120b-a12b',
        'openai/gpt-oss-20b',
    ])('accepts %s', (modelId) => {
        expect(isChat(modelId)).toBe(true)
    })

    it.each([
        'ft:gpt-4o-2024-08-06:acme:support:9xYz',
        'ft:gpt-4o-2024-08-06:acme:content-moderation:9xYz',
        'ft:gpt-4o-mini-2024-07-18:voiceflow::AbCd',
        'ft:gpt-4o-mini-2024-07-18:acme:tts-helper:AbCd',
        'ft:gpt-4o-mini-2024-07-18:personal::AbCd:ckpt-step-100',
        'ft:open-mistral-7b:voice-bot:20240514:7e773925',
        'gpt-35-turbo-0613.ft-b044a9d3cf9c4228b5d393567f693b83',
        'gpt-4o-mini-2024-07-18.ft-0ab3f80e-voice-agent',
    ])('accepts the fine-tune %s, judged by its base model rather than the name its owner chose', (modelId) => {
        expect(isChat(modelId)).toBe(true)
    })

    it('rejects a fine-tune whose base model cannot chat', () => {
        expect(isChat('ft:babbage-002:acme::AbCd')).toBe(false)
    })

    it('accepts a model id nobody has seen, so a self-hoster keeps their own model', () => {
        expect(isChat('my-company-llm-v2')).toBe(true)
    })

    it('accepts an image-reading chat model, which the bare image rule used to eat', () => {
        expect(isChat('gpt-4o-image-input')).toBe(true)
    })

    it('ignores case and surrounding space, so a provider echoing an odd id still filters', () => {
        expect(isChat(' WHISPER-1 ')).toBe(false)
        expect(isChat(' GPT-4O ')).toBe(true)
    })
})

describe('Google models that Google has deprecated', () => {
    const deprecated = ['gemini-2.5-pro', 'gemini-2.5-flash']

    it('are not offered to someone using their own Google key, since new Google projects cannot call them', () => {
        for (const provider of [AIProviderName.GOOGLE, AIProviderName.VERTEX]) {
            const offered = (aiProviderUtils.getCuratedChatModels({ provider }) ?? []).map((model) => model.id)
            expect(offered.some((id) => deprecated.includes(id))).toBe(false)
            expect(offered.length).toBeGreaterThan(0)
        }
    })

    it('still run for a step or key that chose them, but only after every current model', () => {
        const runnable = aiProviderUtils.runnableChatModelIds({ provider: AIProviderName.GOOGLE })
        const offered = (aiProviderUtils.getCuratedChatModels({ provider: AIProviderName.GOOGLE }) ?? []).map((model) => model.id)

        expect(runnable.slice(0, offered.length)).toEqual(offered)
        expect(runnable.slice(offered.length)).toEqual(deprecated)
    })

    it('still run on Activepieces credits, so steps saved with them keep working', () => {
        for (const model of deprecated) {
            expect(ALLOWED_CHAT_MODELS_BY_PROVIDER[AIProviderName.ACTIVEPIECES]).toContain(`google/${model}`)
        }
    })

    it('are still recognised as our own model ids, so analytics and billing keep the name', () => {
        for (const model of deprecated) {
            expect(aiProviderUtils.isCuratedChatModelId({ modelId: model })).toBe(true)
        }
    })

    it('are never the default for image generation with a Google key', () => {
        expect(AI_PROVIDER_CAPABILITIES[AIProviderName.GOOGLE].defaultImageModel).toBe('gemini-3.1-flash-image')
    })
})
