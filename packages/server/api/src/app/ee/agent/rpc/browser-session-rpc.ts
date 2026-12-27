import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { BrowserSessionEndReason, BrowserSessionStatus, CloseBrowserSessionRequest, GetBrowserSessionStatusRequest, GetOrCreateBrowserSessionRequest, GetOrCreateBrowserSessionResponse, TouchBrowserSessionRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentHelpers } from '../agent-helpers'
import { browserSessionService } from '../browser/browser-session-service'

export const browserSessionRpc = (log: FastifyBaseLogger) => ({
    async getOrCreateBrowserSession(input: GetOrCreateBrowserSessionRequest): Promise<GetOrCreateBrowserSessionResponse> {
        await assertConversationOwner(input)
        return browserSessionService(log).getOrCreate({ conversationId: input.conversationId, platformId: input.platformId, userId: input.userId, reopenApproved: input.reopenApproved === true, allowedDomains: input.allowedDomains ?? null, limits: { idleTimeoutMinutes: input.idleTimeoutMinutes, maxDurationMinutes: input.maxDurationMinutes } })
    },
    async getBrowserSessionStatus(input: GetBrowserSessionStatusRequest): Promise<BrowserSessionStatus> {
        await assertConversationOwner(input)
        return browserSessionService(log).getStatus({ conversationId: input.conversationId, consumeHandedBack: input.consumeHandedBack === true })
    },
    async touchBrowserSession(input: TouchBrowserSessionRequest): Promise<BrowserSessionStatus> {
        await assertConversationOwner(input)
        return browserSessionService(log).touch({ conversationId: input.conversationId })
    },
    async closeBrowserSession(input: CloseBrowserSessionRequest): Promise<void> {
        await assertConversationOwner(input)
        await browserSessionService(log).close({ conversationId: input.conversationId, reason: BrowserSessionEndReason.CLOSED_BY_AGENT })
    },
})

async function assertConversationOwner({ conversationId, platformId, userId }: { conversationId: string, platformId: string, userId: string }): Promise<void> {
    const exists = await agentHelpers.conversationRepo().existsBy({ id: conversationId, platformId, userId })
    if (!exists) {
        throw new ActivepiecesError({ code: ErrorCode.ENTITY_NOT_FOUND, params: { entityId: conversationId, entityType: 'AgentConversation' } })
    }
}
