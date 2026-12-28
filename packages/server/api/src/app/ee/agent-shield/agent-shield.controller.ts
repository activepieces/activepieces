import { ListShieldEventsRequest, SaveShieldPolicyRequest, ShieldEventsPage, ShieldPolicy, TestShieldRequest, TestShieldResponse } from '@activepieces/core-guardrails'
import { PrincipalType } from '@activepieces/shared'
import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { securityAccess } from '../../core/security/authorization/fastify-security'
import { agentShieldService } from './agent-shield.service'

export const agentShieldController: FastifyPluginAsyncZod = async (app) => {
    app.get('/policy', GetPolicy, async (request) => {
        return agentShieldService(request.log).getPolicy({ platformId: request.principal.platform.id })
    })

    app.post('/policy', SavePolicy, async (request) => {
        return agentShieldService(request.log).savePolicy({ platformId: request.principal.platform.id, rules: request.body.rules })
    })

    app.delete('/policy', ResetPolicy, async (request) => {
        return agentShieldService(request.log).resetPolicy({ platformId: request.principal.platform.id })
    })

    app.post('/test', TestPolicy, async (request) => {
        return agentShieldService(request.log).test({ platformId: request.principal.platform.id, userId: request.principal.id, request: request.body })
    })

    app.get('/events', ListEvents, async (request) => {
        return agentShieldService(request.log).listEvents({ platformId: request.principal.platform.id, request: request.query })
    })
}

const GetPolicy = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['agent-shield'],
        response: {
            200: ShieldPolicy,
        },
    },
}

const SavePolicy = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['agent-shield'],
        body: SaveShieldPolicyRequest,
        response: {
            200: ShieldPolicy,
        },
    },
}

const ResetPolicy = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['agent-shield'],
        response: {
            200: ShieldPolicy,
        },
    },
}

const TestPolicy = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['agent-shield'],
        body: TestShieldRequest,
        response: {
            200: TestShieldResponse,
        },
    },
}

const ListEvents = {
    config: {
        security: securityAccess.platformAdminOnly([PrincipalType.USER, PrincipalType.SERVICE]),
        mcp: { deny: true },
    },
    schema: {
        tags: ['agent-shield'],
        querystring: ListShieldEventsRequest,
        response: {
            200: ShieldEventsPage,
        },
    },
}
