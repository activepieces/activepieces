import { RecordShieldEventsRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { agentShieldService } from '../../agent-shield/agent-shield.service'

export const shieldRpc = (log: FastifyBaseLogger) => ({
    async recordShieldEvents(input: RecordShieldEventsRequest): Promise<void> {
        await agentShieldService(log).recordEvents({ platformId: input.platformId, events: input.events })
    },
})
