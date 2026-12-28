import { AIProviderName } from '@activepieces/core-utils'
import { modelTierCatalog } from '@activepieces/server-utils'
import { AIProviderModelType, aiProviderUtils, McpToolDefinition, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { aiProviderService } from '../../ai/ai-provider-service'
import { mcpUtils } from './mcp-utils'

const providerSchema = z.enum(Object.values(AIProviderName) as [AIProviderName, ...AIProviderName[]])

const listAiModelsInput = z.object({
    provider: providerSchema.optional().describe('Filter by provider name. Omit to list all configured providers and their models.'),
})

export const apListAiModelsTool = (mcp: ProjectScopedMcpServer, log: FastifyBaseLogger): McpToolDefinition => {
    return {
        title: 'ap_list_ai_models',
        description: 'List configured AI providers and their available models. Use this to discover valid provider and model values for AI steps (Ask AI, Summarize, Classify, Extract and Run Agent). The output shows provider names and model IDs needed for the aiProviderModel input.',
        inputSchema: listAiModelsInput.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        execute: async (args) => {
            try {
                const { provider: filterProvider } = listAiModelsInput.parse(args)

                const platformId = await mcpUtils.resolvePlatformId({ mcp, log })
                const service = aiProviderService(log)
                const providers = await service.listForProject({ platformId, projectId: mcp.projectId })

                if (providers.length === 0) {
                    return {
                        content: [{ type: 'text', text: 'No AI providers configured. Ask a platform admin to add one in Settings → AI Providers.' }],
                        structuredContent: { providers: [] },
                    }
                }

                const filteredProviders = filterProvider
                    ? providers.filter(p => p.provider === filterProvider)
                    : providers

                if (filteredProviders.length === 0) {
                    const available = providers.map(p => p.provider).join(', ')
                    return {
                        content: [{ type: 'text', text: `Provider "${filterProvider}" is not configured. Available providers: ${available}` }],
                        structuredContent: { providers: [] },
                    }
                }

                const MAX_MODELS_PER_PROVIDER = 20
                const structuredProviders: Array<{ provider: string, displayName: string, models: Array<{ id: string, name: string }> }> = []
                const sections = await Promise.all(
                    filteredProviders.map(async (p) => {
                        try {
                            const models = await service.listModels({ platformId, provider: p.provider, scope: { type: 'project', projectId: mcp.projectId } })
                            const textModels = models.filter(m => m.type === AIProviderModelType.TEXT && runAgentCanCall({ provider: p.provider, modelId: m.id }))
                            const capped = textModels.slice(0, MAX_MODELS_PER_PROVIDER)
                            structuredProviders.push({
                                provider: p.provider,
                                displayName: p.name,
                                models: capped.map(m => ({ id: m.id, name: m.name })),
                            })
                            const modelLines = capped.length > 0
                                ? capped.map(m => `    - ${m.name} (id: ${m.id})`).join('\n')
                                : '    (no text models available)'
                            const overflow = textModels.length > MAX_MODELS_PER_PROVIDER
                                ? `\n    ... and ${textModels.length - MAX_MODELS_PER_PROVIDER} more${filterProvider ? '' : ` (use provider="${p.provider}" to see all)`}`
                                : ''
                            return `- ${p.provider} (${p.name}) — ${textModels.length} text model(s)\n  Models:\n${modelLines}${overflow}`
                        }
                        catch (err) {
                            log.warn({ error: err, provider: p.provider }, 'ap_list_ai_models: failed to fetch models for provider')
                            structuredProviders.push({ provider: p.provider, displayName: p.name, models: [] })
                            return `- ${p.provider} (${p.name})\n  (failed to fetch models)`
                        }
                    }),
                )

                return {
                    content: [{
                        type: 'text',
                        text: `Configured AI Providers:\n\n${sections.join('\n\n')}\n\nUsage: when configuring an AI step (Ask AI, Summarize, Classify, Extract or Run Agent), set aiProviderModel to a provider and model id from the list above, e.g. ${JSON.stringify(mcpUtils.AI_MODEL_PROVIDER_EXAMPLE)}, or to ${JSON.stringify(mcpUtils.AI_MODEL_TIER_EXAMPLE)} to use a model tier.`,
                    }],
                    structuredContent: { providers: structuredProviders },
                }
            }
            catch (err) {
                log.error({ error: err, project: { id: mcp.projectId } }, 'ap_list_ai_models failed')
                return mcpUtils.mcpToolError('Failed to list AI models', err)
            }
        },
    }
}

function runAgentCanCall({ provider, modelId }: { provider: AIProviderName, modelId: string }): boolean {
    return provider !== AIProviderName.ACTIVEPIECES
        || aiProviderUtils.isManagedChatModelId({ modelId })
        || modelTierCatalog.current('flow').tiers.some((tier) => tier.modelId === modelId)
}
