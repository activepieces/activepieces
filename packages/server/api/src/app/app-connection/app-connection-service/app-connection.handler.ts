import { isDeepStrictEqual } from 'node:util'
import { ActivepiecesError, ErrorCode, FlowId, isNil, PlatformId, ProjectId, tryCatch, unique, UserId } from '@activepieces/core-utils'
import { PropertyType } from '@activepieces/pieces-framework'
import { AppConnection, AppConnectionStatus, AppConnectionType, AppConnectionValue, AppConnectionWithoutSensitiveData, ApplicationEventName, CloudOAuth2ConnectionValue, EngineResponse, EngineResponseStatus, ExecuteRefreshTokenAuthResponse, PopulatedFlow, WorkerJobType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { lru, LRU } from 'tiny-lru'
import { ArrayContains, ArrayOverlap, Not } from 'typeorm'
import { transaction } from '../../core/db/transaction'
import { distributedLock } from '../../database/redis-connections'
import { flowService } from '../../flows/flow/flow.service'
import { flowVersionRepo } from '../../flows/flow-version/flow-version.service'
import { applicationEvents } from '../../helper/application-events'
import { encryptUtils } from '../../helper/encryption'
import { exceptionHandler } from '../../helper/exception-handler'
import { getPiecePackageWithoutArchive, pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { userInteractionWatcher } from '../../workers/user-interaction-watcher'
import { AppConnectionSchema } from '../app-connection.entity'
import { appConnectionsRepo } from './app-connection-service'
import { oauth2Handler } from './oauth2'
import { oauth2Util } from './oauth2/oauth2-util'
import { sharedRefreshToken } from './oauth2/shared-refresh-token'

export const appConnectionHandler = (log: FastifyBaseLogger) => ({
    async replaceConnectionInFlows({ flows, appConnection, newAppConnection, userId, platformId, applyToPublishedVersions }: ReplaceConnectionInFlowsParams): Promise<void> {
        const flowIdsToRepublish = applyToPublishedVersions
            ? await findFlowIdsToRepublish({ flows, externalId: appConnection.externalId })
            : new Set<FlowId>()

        await Promise.all(flows.map(async (flow) => {
            await flowService(log).replaceConnection({
                id: flow.id,
                projectId: flow.projectId,
                platformId,
                userId,
                sourceExternalId: appConnection.externalId,
                targetExternalId: newAppConnection.externalId,
                applyToPublishedVersion: flowIdsToRepublish.has(flow.id),
                auditExplanation: `replaced connection "${appConnection.displayName}" with "${newAppConnection.displayName}".`,
            })
        }))
    },

    async refresh(connection: AppConnection, projectId: ProjectId, log: FastifyBaseLogger): Promise<AppConnection> {
        switch (connection.value.type) {
            case AppConnectionType.PLATFORM_OAUTH2:
                connection.value = await oauth2Handler[connection.value.type](log).refresh({
                    pieceName: connection.pieceName,
                    platformId: connection.platformId,
                    projectId,
                    connectionValue: connection.value,
                })
                break
            case AppConnectionType.CLOUD_OAUTH2:
                connection.value = await oauth2Handler[connection.value.type](log).refresh({
                    pieceName: connection.pieceName,
                    platformId: connection.platformId,
                    projectId,
                    connectionValue: connection.value,
                })
                break
            case AppConnectionType.OAUTH2:
                connection.value = await oauth2Handler[connection.value.type](log).refresh({
                    pieceName: connection.pieceName,
                    platformId: connection.platformId,
                    projectId,
                    connectionValue: connection.value,
                })
                break
            case AppConnectionType.CUSTOM_AUTH: {
                const piece = await getPiecePackageWithoutArchive(log, connection.platformId, {
                    pieceName: connection.pieceName,
                    pieceVersion: connection.pieceVersion,
                })
                log.info({ pieceName: connection.pieceName, externalId: connection.externalId }, '[custom-auth-refresh] submitting token refresh job')
                const engineResponse = await userInteractionWatcher.submitAndWaitForResponse<EngineResponse<ExecuteRefreshTokenAuthResponse>>({
                    piece,
                    platformId: connection.platformId,
                    connectionValue: connection.value,
                    jobType: WorkerJobType.EXECUTE_TOKEN_REFRESH,
                }, log)
                if (engineResponse.status === EngineResponseStatus.TIMEOUT) {
                    log.warn({ pieceName: connection.pieceName }, '[custom-auth-refresh] token refresh timed out — using existing credentials')
                    return connection
                }
                if (engineResponse.status !== EngineResponseStatus.OK) {
                    throw new CustomAuthRefreshError(`Custom auth token refresh failed: ${engineResponse.error ?? 'unknown engine error'}`)
                }
                const refreshResult = engineResponse.response
                if (refreshResult.skipped) {
                    // Piece no longer has onRefreshToken (e.g. piece was updated) — clear
                    // the token so the next needRefresh call re-checks piece metadata.
                    log.info({ pieceName: connection.pieceName }, '[custom-auth-refresh] piece has no refresh callback — clearing stale token')
                    pieceRefreshSupportCache.set(pieceRefreshSupportCacheKey(connection), false)
                    connection.value = {
                        ...connection.value,
                        access_token: undefined,
                        token_refresh_at: undefined,
                    }
                }
                else {
                    log.info({ pieceName: connection.pieceName, expiresIn: refreshResult.expires_in }, '[custom-auth-refresh] token refreshed successfully')
                    connection.value = {
                        ...connection.value,
                        access_token: refreshResult.access_token,
                        token_refresh_at: computeTokenRefreshAt(refreshResult.expires_in),
                    }
                }
                break
            }
            default:
                break
        }
        return connection
    },

    async refreshAndSave({ connection, projectId, force, log }: RefreshAndSaveParams): Promise<AppConnection> {
        const hashes = await sharedRefreshToken.hashes(connection.value)
        const { latest, retry } = await distributedLock(log).runExclusive({
            key: [`refresh_${connection.id}`, ...hashes],
            timeoutInSeconds: 60,
            fn: async () => {
                const current = await this.decryptConnection(await appConnectionsRepo().findOneByOrFail({
                    id: connection.id,
                    platformId: connection.platformId,
                    projectIds: ArrayContains([projectId]),
                }))
                const stale = await this.needRefresh(current, log)
                const holdsWrongLock = !isDeepStrictEqual(hashes, await sharedRefreshToken.hashes(current.value))
                if (holdsWrongLock || (!force && !stale)) {
                    return { latest: current, retry: stale }
                }
                const refreshed = await this.refresh({ ...current }, projectId, log)
                await saveRefreshed({ before: current, refreshed })
                return { latest: refreshed, retry: false }
            },
        })
        return retry ? this.refreshAndSave({ connection: latest, projectId, force, log }) : latest
    },

    /**
 * We should make sure this is accessed only once, as a race condition could occur where the token needs to be
 * refreshed and it gets accessed at the same time, which could result in the wrong request saving incorrect data.
 */
    async lockAndRefreshConnection({
        platformId,
        projectId,
        externalId,
        log,
    }: {
        platformId: PlatformId
        projectId: ProjectId
        externalId: string
        log: FastifyBaseLogger
    }) {

        return distributedLock(log).runExclusive({
            key: `${platformId}_${externalId}`,
            timeoutInSeconds: 60,
            fn: async () => {
                let appConnection: AppConnection | null = null

                try {
                    const encryptedAppConnection = await appConnectionsRepo().findOneBy({
                        projectIds: ArrayContains([projectId]),
                        externalId,
                    })
                    if (isNil(encryptedAppConnection)) {
                        return encryptedAppConnection
                    }
                    appConnection = await this.decryptConnection(encryptedAppConnection)
                    if (!await this.needRefresh(appConnection, log)) {
                        return appConnection
                    }
                    return await this.refreshAndSave({ connection: appConnection, projectId, force: false, log })
                }
                catch (e) {
                    exceptionHandler.handle(e, log)
                    const isOAuth2Error = oauth2Util(log).isUserError(e)
                    const isCustomAuthError = e instanceof CustomAuthRefreshError
                    if (!isNil(appConnection) && (isOAuth2Error || isCustomAuthError)) {
                        appConnection = await saveConnectionStatus({ connection: appConnection, status: AppConnectionStatus.ERROR, platformId, projectId, log })
                    }
                }
                return appConnection
            },
        })
    },
    async revalidateConnection({ id, platformId, projectId, externalId, validate, log }: {
        id: string
        platformId: PlatformId
        projectId: ProjectId
        externalId: string
        validate: (params: { pieceName: string, value: AppConnectionValue }) => Promise<void>
        log: FastifyBaseLogger
    }): Promise<AppConnection | null> {
        return distributedLock(log).runExclusive({
            key: `${platformId}_${externalId}`,
            timeoutInSeconds: 60,
            fn: async () => {
                const encryptedAppConnection = await appConnectionsRepo().findOneBy({
                    id,
                    platformId,
                    projectIds: ArrayContains([projectId]),
                })
                if (isNil(encryptedAppConnection)) {
                    return null
                }
                let appConnection = await this.decryptConnection(encryptedAppConnection)
                if (appConnection.value.type === AppConnectionType.NO_AUTH) {
                    return appConnection
                }
                const forceRefresh = REVALIDATE_FORCE_REFRESH_TYPES.has(appConnection.value.type)
                const skipRefresh = appConnection.value.type === AppConnectionType.PLATFORM_OAUTH2
                try {
                    if (!skipRefresh && (forceRefresh || await this.needRefresh(appConnection, log))) {
                        appConnection = await this.refreshAndSave({ connection: appConnection, projectId, force: forceRefresh, log })
                    }
                }
                catch (e) {
                    exceptionHandler.handle(e, log)
                    const isOAuth2Error = oauth2Util(log).isUserError(e)
                    const isCustomAuthError = e instanceof CustomAuthRefreshError
                    if (!isOAuth2Error && !isCustomAuthError) {
                        throw e
                    }
                    return saveConnectionStatus({ connection: appConnection, status: AppConnectionStatus.ERROR, platformId, projectId, log })
                }
                const { error } = await tryCatch(() => validate({ pieceName: appConnection.pieceName, value: appConnection.value }))
                if (!isNil(error) && !(error instanceof ActivepiecesError && error.error.code === ErrorCode.INVALID_APP_CONNECTION)) {
                    throw error
                }
                return saveConnectionStatus({ connection: appConnection, status: isNil(error) ? AppConnectionStatus.ACTIVE : AppConnectionStatus.ERROR, platformId, projectId, log })
            },
        })
    },
    async decryptConnection(
        encryptedConnection: AppConnectionSchema,
    ): Promise<AppConnection> {
        const value = await encryptUtils.decryptObject<AppConnectionValue>(encryptedConnection.value)
        const connection: AppConnection = {
            ...encryptedConnection,
            value,
        }
        return connection
    },
    async needRefresh(connection: AppConnection, log: FastifyBaseLogger): Promise<boolean> {
        if (connection.status === AppConnectionStatus.ERROR) {
            return false
        }
        switch (connection.value.type) {
            case AppConnectionType.CLOUD_OAUTH2:
                return oauth2Util(log).isExpired(connection.value) || oauth2Util(log).isExpired(sharedRefreshToken.userTokenOf(connection.value) ?? {})
            case AppConnectionType.PLATFORM_OAUTH2:
            case AppConnectionType.OAUTH2:
                return oauth2Util(log).isExpired(connection.value)
            case AppConnectionType.CUSTOM_AUTH: {
                // Once a token exists, check expiry without a metadata lookup.
                if (!isNil(connection.value.access_token)) {
                    return isCustomAuthTokenStale(connection.value)
                }
                // No token yet — only dispatch a refresh job if the piece implements onRefreshToken.
                // Cache the result per piece version to avoid a metadata round-trip on every execution.
                const cacheKey = pieceRefreshSupportCacheKey(connection)
                const cached = pieceRefreshSupportCache.get(cacheKey)
                if (!isNil(cached)) {
                    return cached
                }
                const pieceMetadata = await pieceMetadataService(log).getOrThrow({
                    name: connection.pieceName,
                    version: connection.pieceVersion,
                    platformId: connection.platformId,
                })
                const auth = Array.isArray(pieceMetadata.auth) ? pieceMetadata.auth[0] : pieceMetadata.auth
                const hasRefresh = auth?.type === PropertyType.CUSTOM_AUTH && !isNil(auth.refresh)
                pieceRefreshSupportCache.set(cacheKey, hasRefresh)
                return hasRefresh
            }
            default:
                return false
        }
    },
})


const TOKEN_REFRESH_BUFFER_SECONDS = 15 * 60
const pieceRefreshSupportCache: LRU<boolean> = lru(1000, 0)
const REVALIDATE_FORCE_REFRESH_TYPES: ReadonlySet<AppConnectionType> = new Set([
    AppConnectionType.OAUTH2,
    AppConnectionType.CLOUD_OAUTH2,
])

export function isCustomAuthTokenStale(value: { access_token?: string, token_refresh_at?: number }): boolean {
    if (isNil(value.access_token)) return true
    if (isNil(value.token_refresh_at)) return false
    return dayjs().unix() >= value.token_refresh_at
}

// Returns the unix timestamp at which the token should be refreshed: 15 minutes
// before expiry, but never earlier than half the token's lifetime — otherwise a
// token whose TTL is shorter than the buffer would be considered stale the instant
// it is minted, refreshing on every fetch and defeating the cache. `expiresIn` is
// typed as unknown because it comes from a third-party token response; any
// non-positive or non-finite result means the token never expires, so it never
// needs refreshing.
export function computeTokenRefreshAt(expiresIn: unknown): number | undefined {
    const expiresInSeconds = Number(expiresIn)
    if (!Number.isFinite(expiresInSeconds) || expiresInSeconds <= 0) {
        return undefined
    }
    const buffer = Math.min(TOKEN_REFRESH_BUFFER_SECONDS, Math.floor(expiresInSeconds / 2))
    return dayjs().unix() + expiresInSeconds - buffer
}

function pieceRefreshSupportCacheKey(connection: Pick<AppConnection, 'platformId' | 'pieceName' | 'pieceVersion'>): string {
    return `${connection.platformId}:${connection.pieceName}@${connection.pieceVersion}`
}

class CustomAuthRefreshError extends Error {
    constructor(message: string) {
        super(message)
        this.name = 'CustomAuthRefreshError'
    }
}

async function findFlowIdsToRepublish({ flows, externalId }: FindFlowIdsToRepublishParams): Promise<Set<FlowId>> {
    const publishedFlows = flows.filter((flow) => !isNil(flow.publishedVersionId))
    if (publishedFlows.length === 0) {
        return new Set()
    }

    const rows = await flowVersionRepo()
        .createQueryBuilder('flow_version')
        .select('flow.id', 'flowId')
        .innerJoin('flow', 'flow', 'flow."publishedVersionId" = flow_version.id')
        .where('flow.id IN (:...flowIds)', { flowIds: publishedFlows.map((flow) => flow.id) })
        .andWhere('flow."projectId" IN (:...projectIds)', { projectIds: unique(publishedFlows.map((flow) => flow.projectId)) })
        .andWhere('flow_version."connectionIds" && :externalIds', { externalIds: [externalId] })
        .getRawMany<{ flowId: FlowId }>()
    return new Set(rows.map((row) => row.flowId))
}

async function saveRefreshed({ before, refreshed }: SaveRefreshedParams): Promise<void> {
    await transaction(async (entityManager) => {
        const repo = appConnectionsRepo(entityManager)
        await repo.update(refreshed.id, { status: AppConnectionStatus.ACTIVE, ...await toStoredValue(refreshed.value) })
        const [beforeValue, refreshedValue] = [before.value, refreshed.value]
        if (beforeValue.type !== AppConnectionType.CLOUD_OAUTH2 || refreshedValue.type !== AppConnectionType.CLOUD_OAUTH2) {
            return
        }
        const sharingConnections = await repo.find({
            where: { id: Not(refreshed.id), refreshTokenHashes: ArrayOverlap(await sharedRefreshToken.hashes(beforeValue)) },
            order: { id: 'ASC' },
            lock: { mode: 'pessimistic_write' },
        })
        const rows = await Promise.all(sharingConnections.map(async ({ id, value }) => ({
            id,
            ...await toStoredValue(sharedRefreshToken.applyRefresh({
                value: await encryptUtils.decryptObject<CloudOAuth2ConnectionValue>(value),
                before: beforeValue,
                after: refreshedValue,
            })),
        })))
        await entityManager.query(`
            UPDATE "app_connection" SET "value" = row."value", "refreshTokenHashes" = row."refreshTokenHashes", "updated" = now()
              FROM jsonb_to_recordset($1::jsonb) AS row("id" varchar, "value" jsonb, "refreshTokenHashes" varchar[])
             WHERE "app_connection"."id" = row."id"
        `, [JSON.stringify(rows)])
    })
}

async function toStoredValue(value: AppConnectionValue): Promise<Pick<AppConnectionSchema, 'value' | 'refreshTokenHashes'>> {
    return {
        value: await encryptUtils.encryptObject(value),
        refreshTokenHashes: await sharedRefreshToken.hashes(value),
    }
}

async function saveConnectionStatus({ connection, status, platformId, projectId, log }: SaveConnectionStatusParams): Promise<AppConnection> {
    const updated = dayjs().toISOString()
    await appConnectionsRepo().update(connection.id, { status, updated })
    const savedConnection: AppConnection = { ...connection, status, updated }
    if (status === AppConnectionStatus.ERROR && connection.status !== AppConnectionStatus.ERROR) {
        applicationEvents(log).sendWorkerEvent({
            platformId,
            projectId,
            action: ApplicationEventName.CONNECTION_FAILED,
            data: {
                connection: {
                    id: savedConnection.id,
                    externalId: savedConnection.externalId,
                    displayName: savedConnection.displayName,
                    pieceName: savedConnection.pieceName,
                    type: savedConnection.type,
                    status: savedConnection.status,
                    created: savedConnection.created,
                    updated: savedConnection.updated,
                },
            },
        })
    }
    return savedConnection
}

type RefreshAndSaveParams = {
    connection: AppConnection
    projectId: ProjectId
    force: boolean
    log: FastifyBaseLogger
}

type SaveRefreshedParams = {
    before: AppConnection
    refreshed: AppConnection
}

type SaveConnectionStatusParams = {
    connection: AppConnection
    status: AppConnectionStatus
    platformId: PlatformId
    projectId: ProjectId
    log: FastifyBaseLogger
}

type ReplaceConnectionInFlowsParams = {
    flows: PopulatedFlow[]
    appConnection: AppConnectionWithoutSensitiveData
    newAppConnection: AppConnectionWithoutSensitiveData
    userId: UserId
    platformId: PlatformId
    applyToPublishedVersions: boolean
}

type FindFlowIdsToRepublishParams = {
    flows: PopulatedFlow[]
    externalId: string
}

