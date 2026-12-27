import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { platformMustHaveFeatureEnabled } from '../authentication/ee-authorization'
import { agentController } from './agent-controller'
import { agentConversationController } from './agent-conversation-controller'
import { agentRunHistoryController } from './agent-run-history-controller'
import { browserController } from './browser/browser-controller'
import { chatVisibilityGuard } from './chat-visibility-helper'
import { chatPersonalizationController } from './personalization/chat-personalization-controller'

export const agentModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(async (chatSurface) => {
        chatSurface.addHook('preHandler', chatVisibilityGuard)
        await chatSurface.register(agentConversationController, { prefix: '/v1/agents' })
        await chatSurface.register(chatPersonalizationController, { prefix: '/v1/agents/personalization' })
    })
    await app.register(async (agentSurface) => {
        agentSurface.addHook('preHandler', platformMustHaveFeatureEnabled((platform) => platform.plan.agentsEnabled))
        await agentSurface.register(agentController, { prefix: '/v1/agents' })
        await agentSurface.register(agentRunHistoryController, { prefix: '/v1/agents' })
        await agentSurface.register(browserController, { prefix: '/v1/agents' })
    })
}
