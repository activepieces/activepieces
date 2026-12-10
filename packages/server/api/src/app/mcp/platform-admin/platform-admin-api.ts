import { assertNotNullOrUndefined, isNil, isObject } from '@activepieces/core-utils'
import { PrincipalType } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, HTTPMethods, RouteOptions } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { z } from 'zod'
import { accessTokenManager } from '../../authentication/lib/access-token-manager'
import { userIdentityService } from '../../authentication/user-identity/user-identity-service'
import { AuthorizationType, RouteKind } from '../../core/security/authorization/common'
import { userService } from '../../user/user-service'
import { adminChange } from './admin-change/admin-change'

let server: FastifyInstance | null = null
let exposedRoutesCache: ExposedRoute[] | null = null
let registeredRoutes: RouteOptions[] = []

function collectRoutes(app: FastifyInstance): void {
    server = app
    registeredRoutes = []
    exposedRoutesCache = null
    app.addHook('onRoute', (route) => {
        registeredRoutes.push(route)
        route.preHandler = [...toArray(route.preHandler), describeAfterRouteChecks]
    })
}

function toArray<T>(value: T | T[] | undefined): T[] {
    return isNil(value) ? [] : Array.isArray(value) ? value : [value]
}

async function describeAfterRouteChecks(request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> {
    if (isMcpCall(request) && !isNil(request.headers[MCP_DESCRIBE_HEADER])) {
        return adminChange.answer(request, reply)
    }
    return undefined
}

function guardMcpCalls(app: FastifyInstance): void {
    app.addHook('preValidation', async (request, reply) => {
        if (!isMcpCall(request)) {
            return
        }
        const mcp = request.routeOptions.config.mcp
        if (isNil(exposedDoc({ mcp, method: request.method }))) {
            return reply.code(StatusCodes.FORBIDDEN).send({ message: 'This endpoint is not available to MCP tools. Do not retry it: tell the user to do this in Platform Admin themselves.' })
        }
        const writableFields = mcp?.writableFields ?? []
        const sendsOnlyWritableFields = request.method === 'GET' || [request.body, request.query].every((part) => sendsOnly({ part, fields: writableFields }))
        if (!sendsOnlyWritableFields) {
            return reply.code(StatusCodes.FORBIDDEN).send({ message: `MCP tools may only send these fields to this endpoint: ${writableFields.join(', ') || 'none'}. Do not retry other fields: tell the user to change them in Platform Admin themselves.` })
        }
    })
    app.addHook('onSend', async (request, reply) => {
        const isRoutedMcpCall = isMcpCall(request) && !isNil(request.routeOptions.url)
        if (isRoutedMcpCall) {
            void reply.header(MCP_ROUTE_HEADER, request.routeOptions.url)
        }
    })
}

function page(doc: string): (route: RouteOptions) => void {
    return (route) => {
        if (!isNil(route.config) && isCallableByUser(route)) {
            route.config.mcp = { doc, ...route.config.mcp }
        }
    }
}

function routes(): PlatformAdminRoute[] {
    return registeredRoutes
        .filter((route) => isCallableByUser(route) && (!isNil(route.config?.mcp) || isAdminOnly(route)))
        .flatMap((route) => (Array.isArray(route.method) ? route.method : [route.method])
            .filter((method) => method !== 'HEAD')
            .map((method) => ({ method, url: route.url, mcp: route.config?.mcp, schema: route.schema })))
}

function exposedRoutes(): ExposedRoute[] {
    exposedRoutesCache ??= routes().flatMap(({ method, url, mcp, schema }) => {
        const doc = exposedDoc({ mcp, method })
        return isNil(doc) ? [] : [{ method, url, doc, redact: mcp?.redact ?? [], writableFields: method === 'GET' ? null : mcp?.writableFields ?? [], schema: describeSchema(schema) }]
    })
    return exposedRoutesCache
}

function docs(): string[] {
    return [...new Set(exposedRoutes().map((route) => route.doc))].sort()
}

function exposedDoc({ mcp, method }: { mcp: McpRouteConfig | undefined, method: string }): string | null {
    const doc = mcp?.doc
    const isReadOrAllowlistedWrite = method === 'GET' || !isNil(mcp?.writableFields)
    const isExposed = !isNil(doc) && mcp?.deny !== true && isReadOrAllowlistedWrite
    return isExposed ? doc : null
}

function sendsOnly({ part, fields }: { part: unknown, fields: string[] }): boolean {
    if (isNil(part)) {
        return true
    }
    return isObject(part) && Object.keys(part).every((key) => fields.includes(key))
}

function isMcpCall(request: FastifyRequest): boolean {
    return !isNil(request.headers[MCP_ORIGIN_HEADER])
}

function isCallableByUser(route: RouteOptions): boolean {
    const security = route.config?.security
    return security?.kind === RouteKind.AUTHENTICATED && 'allowedPrincipals' in security.authorization && security.authorization.allowedPrincipals.includes(PrincipalType.USER)
}

function isAdminOnly(route: RouteOptions): boolean {
    const security = route.config?.security
    return security?.kind === RouteKind.AUTHENTICATED && security.authorization.type === AuthorizationType.PLATFORM && security.authorization.adminOnly
}

function describeSchema(schema: RouteOptions['schema']): Record<string, unknown> {
    const parts = { params: schema?.params, query: schema?.querystring, body: schema?.body }
    return Object.fromEntries(Object.entries(parts).flatMap(([key, schema]) => schema instanceof z.ZodType
        ? [[key, z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })]]
        : []))
}

async function call({ userId, method, path, query, body, describe = false, log }: PlatformAdminCallParams): Promise<CallResult> {
    if (isNil(server)) {
        throw new Error('platformAdminApi.collectRoutes was not called')
    }
    const user = await userService(log).getOneOrFail({ id: userId })
    assertNotNullOrUndefined(user.platformId, 'platformId')
    const identity = await userIdentityService(log).getOneOrFail({ id: user.identityId })
    const token = await accessTokenManager(log).generateToken({
        id: user.id,
        type: PrincipalType.USER,
        platform: { id: user.platformId },
        tokenVersion: identity.tokenVersion,
    }, TOKEN_TTL_SECONDS)
    const response = await server.inject({
        method,
        url: path,
        query,
        payload: body,
        headers: { authorization: `Bearer ${token}`, [MCP_ORIGIN_HEADER]: 'true', ...(describe ? { [MCP_DESCRIBE_HEADER]: 'true' } : {}) },
    })
    const routeHeader = response.headers[MCP_ROUTE_HEADER]
    return {
        statusCode: response.statusCode,
        body: response.body,
        route: typeof routeHeader === 'string' ? routeHeader : null,
    }
}

export const platformAdminApi = {
    collectRoutes,
    guardMcpCalls,
    page,
    routes,
    exposedRoutes,
    docs,
    call,
}

const MCP_ORIGIN_HEADER = 'x-ap-mcp-origin'
const MCP_ROUTE_HEADER = 'x-ap-mcp-route'
const MCP_DESCRIBE_HEADER = 'x-ap-mcp-describe'
const TOKEN_TTL_SECONDS = 60

export type McpRouteConfig = {
    doc?: string
    deny?: boolean
    writableFields?: string[]
    redact?: string[]
}

type PlatformAdminRoute = {
    method: HTTPMethods
    url: string
    mcp: McpRouteConfig | undefined
    schema: RouteOptions['schema']
}

type ExposedRoute = {
    method: HTTPMethods
    url: string
    doc: string
    redact: string[]
    writableFields: string[] | null
    schema: Record<string, unknown>
}

export type PlatformAdminCallParams = {
    userId: string
    method: 'GET' | 'POST' | 'DELETE'
    path: string
    query?: Record<string, string>
    body?: Record<string, unknown>
    describe?: boolean
    log: FastifyBaseLogger
}

type CallResult = {
    statusCode: number
    body: string
    route: string | null
}
