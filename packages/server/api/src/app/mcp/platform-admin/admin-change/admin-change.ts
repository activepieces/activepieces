import { isNil, tryCatch } from '@activepieces/core-utils'
import { FastifyReply, FastifyRequest } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { ADMIN_CHANGE_REFUSED, AdminChangeRefusal, AdminChangeTemplate } from './admin-change-kit'
import { aiTemplates } from './ai-templates'
import { generalTemplates } from './general-templates'
import { pieceTemplates } from './piece-templates'
import { projectTemplates } from './project-templates'
import { securityTemplates } from './security-templates'
import { workerTemplates } from './worker-templates'

const TEMPLATES: Record<string, AdminChangeTemplate> = {
    ...generalTemplates,
    ...aiTemplates,
    ...projectTemplates,
    ...pieceTemplates,
    ...securityTemplates,
    ...workerTemplates,
}

function routeKey({ method, url }: { method: string, url: string }): string {
    return `${method} ${url.replace(/\/$/, '')}`
}

async function answer(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
    const template = TEMPLATES[routeKey({ method: request.method, url: request.routeOptions.url ?? '' })]
    if (isNil(template)) {
        return reply.code(StatusCodes.FORBIDDEN).send({ message: 'This change can\'t be shown to the user for approval. Do not retry it: tell the user to do this in Platform Admin themselves.' })
    }
    const { data, error } = await tryCatch(() => template({
        platformId: request.principal.platform.id,
        params: (request.params ?? {}) as Record<string, string>,
        query: (request.query ?? {}) as Record<string, unknown>,
        body: (request.body ?? {}) as Record<string, unknown>,
        log: request.log,
    }))
    if (error instanceof AdminChangeRefusal) {
        return reply.code(isNil(error.blocked) ? StatusCodes.BAD_REQUEST : StatusCodes.CONFLICT).send({ code: ADMIN_CHANGE_REFUSED, message: error.message, blocked: error.blocked })
    }
    if (!isNil(error)) {
        throw error
    }
    return reply.code(StatusCodes.OK).send(data)
}

export const adminChange = {
    answer,
    hasTemplate: (route: { method: string, url: string }): boolean => !isNil(TEMPLATES[routeKey(route)]),
}
