import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { BrowserConnectionScope, BrowserProvider, ChatBrowserConnection, ConnectBrowserProviderRequest, UpdateBrowserConnectionSettingsRequest } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../../../core/db/repo-factory'
import { encryptUtils } from '../../../helper/encryption'
import { ChatBrowserConnectionEntity, ChatBrowserConnectionSchema } from './chat-browser-connection-entity'
import { BrowserProviderError } from './providers/browser-provider'
import { browserProviders } from './providers/browser-providers'

export const browserConnectionService = (log: FastifyBaseLogger) => ({
    async get(owner: ConnectionOwner): Promise<ChatBrowserConnection | null> {
        const row = await repo().findOneBy(ownerWhere(owner))
        return isNil(row) ? null : toView(row)
    },

    async getWithKey({ platformId, id }: { platformId: string, id: string }): Promise<ResolvedBrowserConnection | null> {
        const row = await repo().findOneBy({ id, platformId })
        return isNil(row) ? null : decrypt(row)
    },

    async getOwnWithKey(owner: ConnectionOwner): Promise<ResolvedBrowserConnection | null> {
        const row = await repo().findOneBy(ownerWhere(owner))
        return isNil(row) ? null : decrypt(row)
    },

    async resolveForSession({ platformId, userId, platformOnly }: { platformId: string, userId: string, platformOnly: boolean }): Promise<ResolvedBrowserConnection | null> {
        const rows = await repo().find({
            where: [
                ...(platformOnly ? [] : [{ platformId, scope: BrowserConnectionScope.USER, userId }]),
                { platformId, scope: BrowserConnectionScope.PLATFORM },
            ],
        })
        const chosen = rows.find((row) => row.scope === BrowserConnectionScope.USER) ?? rows.find((row) => row.scope === BrowserConnectionScope.PLATFORM)
        return isNil(chosen) ? null : decrypt(chosen)
    },

    async hasConnection({ platformId, userId }: { platformId: string, userId: string }): Promise<boolean> {
        return repo().exists({
            where: [
                { platformId, scope: BrowserConnectionScope.USER, userId },
                { platformId, scope: BrowserConnectionScope.PLATFORM },
            ],
        })
    },

    async validateKey({ provider, apiKey }: { provider: BrowserProvider, apiKey: string }): Promise<void> {
        const { error } = await tryCatch(() => browserProviders.get(provider).validateKey({ apiKey }))
        if (isNil(error)) {
            return
        }
        const invalidKey = error instanceof BrowserProviderError && error.kind === 'invalid_key'
        log.warn({ browserProvider: { name: provider, errorKind: error instanceof BrowserProviderError ? error.kind : 'unexpected' } }, '[browserConnectionService#validateKey] Provider rejected key validation')
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: invalidKey ? BROWSER_KEY_REJECTED : BROWSER_PROVIDER_UNREACHABLE },
        })
    },

    async upsert({ owner, request }: { owner: ConnectionOwner, request: ConnectBrowserProviderRequest }): Promise<ChatBrowserConnection> {
        const existing = await repo().findOneBy(ownerWhere(owner))
        const encryptedKey = await encryptUtils.encryptString(request.apiKey)
        const values = {
            provider: request.provider,
            apiKey: encryptedKey,
            idleTimeoutMinutes: request.idleTimeoutMinutes,
            maxDurationMinutes: request.maxDurationMinutes,
            stealthOnPublicSites: owner.scope === BrowserConnectionScope.PLATFORM && request.stealthOnPublicSites === true,
        }
        if (isNil(existing)) {
            await repo().insert({
                id: apId(),
                platformId: owner.platformId,
                scope: owner.scope,
                userId: owner.scope === BrowserConnectionScope.USER ? owner.userId : null,
                ...values,
            })
        }
        else {
            await repo().update({ id: existing.id, platformId: owner.platformId }, values)
        }
        return getOrThrow(owner)
    },

    async updateSettings({ owner, request }: { owner: ConnectionOwner, request: UpdateBrowserConnectionSettingsRequest }): Promise<ChatBrowserConnection> {
        const existing = await repo().findOneBy(ownerWhere(owner))
        if (isNil(existing)) {
            throw notFound(owner)
        }
        await repo().update({ id: existing.id, platformId: owner.platformId }, {
            idleTimeoutMinutes: request.idleTimeoutMinutes,
            maxDurationMinutes: request.maxDurationMinutes,
            stealthOnPublicSites: owner.scope === BrowserConnectionScope.PLATFORM ? request.stealthOnPublicSites ?? existing.stealthOnPublicSites : false,
        })
        return getOrThrow(owner)
    },

    async delete(owner: ConnectionOwner): Promise<void> {
        await repo().delete(ownerWhere(owner))
    },
})

export const BROWSER_KEY_REJECTED = 'browserProviderKeyRejected'
export const BROWSER_PROVIDER_UNREACHABLE = 'browserProviderUnreachable'

const repo = repoFactory(ChatBrowserConnectionEntity)

async function getOrThrow(owner: ConnectionOwner): Promise<ChatBrowserConnection> {
    const row = await repo().findOneBy(ownerWhere(owner))
    if (isNil(row)) {
        throw notFound(owner)
    }
    return toView(row)
}

function ownerWhere(owner: ConnectionOwner): { platformId: string, scope: BrowserConnectionScope, userId?: string } {
    return owner.scope === BrowserConnectionScope.USER
        ? { platformId: owner.platformId, scope: owner.scope, userId: owner.userId }
        : { platformId: owner.platformId, scope: owner.scope }
}

function notFound(owner: ConnectionOwner): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityId: owner.platformId, entityType: 'ChatBrowserConnection' },
    })
}

function toView(row: ChatBrowserConnectionSchema): ChatBrowserConnection {
    return {
        id: row.id,
        created: row.created,
        updated: row.updated,
        platformId: row.platformId,
        scope: row.scope,
        userId: row.userId ?? null,
        provider: row.provider,
        idleTimeoutMinutes: row.idleTimeoutMinutes,
        maxDurationMinutes: row.maxDurationMinutes,
        stealthOnPublicSites: row.stealthOnPublicSites,
    }
}

async function decrypt(row: ChatBrowserConnectionSchema): Promise<ResolvedBrowserConnection> {
    return {
        connection: toView(row),
        apiKey: await encryptUtils.decryptString(row.apiKey),
    }
}

export type ConnectionOwner =
    | { scope: BrowserConnectionScope.USER, platformId: string, userId: string }
    | { scope: BrowserConnectionScope.PLATFORM, platformId: string }

export type ResolvedBrowserConnection = {
    connection: ChatBrowserConnection
    apiKey: string
}
