import { ActivepiecesError, apId, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { PieceMetadataModel } from '@activepieces/pieces-framework'
import { AppConnection, AppConnectionType, AppConnectionValue, CredentialGrantField, CredentialGrantRecord, PrincipalType, ResolveCredentialGrantResponse } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { appConnectionService } from '../app-connection/app-connection-service/app-connection-service'
import { accessTokenManager } from '../authentication/lib/access-token-manager'
import { getCredentialGrantIndexKey, getCredentialGrantKey } from '../database/redis/keys'
import { distributedStore } from '../database/redis-connections'
import { secretManagersService } from '../ee/secret-managers/secret-managers.service'
import { EncryptedObject, encryptUtils } from '../helper/encryption'
import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'
import { pieceMetadataService } from '../pieces/metadata/piece-metadata-service'
import { AllowedHosts, allowedHostsResolver } from './allowed-hosts-resolver'
import { credentialFieldExtractor } from './credential-field-extractor'
import { credentialProxyAuth } from './credential-proxy-auth'

export const credentialProxyGrantService = (log: FastifyBaseLogger) => ({
    isEnabled(): boolean {
        return credentialProxyAuth.isConfigured()
    },

    async issueForConnection({ connection, projectId, jobId }: IssueForConnectionParams): Promise<AppConnectionValue> {
        if (PIECES_DELIVERED_REAL_CREDENTIALS.has(connection.pieceName)) {
            return connection.value
        }
        const { fields, allowedHosts, allowAnyHost } = await describeConnection({ connection, log })
        if (fields.length === 0) {
            return connection.value
        }
        const grant = await issueOrReuse({
            subject: `connection:${connection.externalId}`,
            record: {
                platformId: connection.platformId,
                projectId,
                jobId,
                connectionExternalId: connection.externalId,
                pieceName: connection.pieceName,
                pieceVersion: connection.pieceVersion,
                fields,
                allowedHosts,
                allowAnyHost,
            },
        })
        return credentialFieldExtractor.applyPlaceholders({
            value: credentialFieldExtractor.redactUnresolvable(connection.value),
            grantId: grant.grantId,
            fields: grant.fields,
        })
    },

    async resolve({ grantId, engineToken }: ResolveParams): Promise<ResolveCredentialGrantResponse> {
        const grant = await loadGrant(grantId)
        if (isNil(grant)) {
            throw grantNotFound(grantId)
        }
        if (!await isPresentedByItsJob({ grant, engineToken, log })) {
            log.warn({ job: { id: grant.jobId }, project: { id: grant.projectId } }, 'Refused a credential grant presented without the engine token of its job')
            throw grantNotFound(grantId)
        }
        const live = await currentStateOf({ grant, log })
        const liveSecretPaths = new Set(live.fields.map((field) => pathKey(field.path)))
        const stillSecret = grant.fields.filter((field) => liveSecretPaths.has(pathKey(field.path)))
        if (stillSecret.length === 0) {
            throw grantNotFound(grantId)
        }
        const fields = stillSecret.flatMap((field) => {
            const value = credentialFieldExtractor.readAtPath({ value: live.value, path: field.path })
            return isNil(value) ? [] : [{ index: field.index, value }]
        })
        return {
            grantId: grant.grantId,
            pieceName: grant.pieceName,
            fields,
            allowedHosts: live.allowedHosts,
            allowAnyHost: live.allowAnyHost,
            expiresAt: grant.expiresAt,
        }
    },
})

async function isPresentedByItsJob({ grant, engineToken, log }: { grant: CredentialGrantRecord, engineToken: string, log: FastifyBaseLogger }): Promise<boolean> {
    const { data: principal } = await tryCatch(() => accessTokenManager(log).verifyPrincipal(engineToken))
    return principal?.type === PrincipalType.ENGINE && principal.id === grant.jobId && principal.projectId === grant.projectId
}

function pathKey(path: string[]): string {
    return JSON.stringify(path)
}

function grantNotFound(grantId: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: {
            entityType: 'CredentialGrant',
            entityId: grantId,
        },
    })
}

async function describeConnection({ connection, log }: { connection: AppConnection, log: FastifyBaseLogger }): Promise<ConnectionDescription> {
    const pieceAuth = needsPieceAuth(connection.value) ? await loadPieceAuth({ connection, log }) : undefined
    const fields = credentialFieldExtractor.extract({ value: connection.value, pieceAuth })
    const excludedPropKeys = new Set(fields.flatMap((field) => (field.path[0] === 'props' && !isNil(field.path[1]) ? [field.path[1]] : [])))
    return { fields, ...allowedHostsResolver.resolve({ value: connection.value, excludedPropKeys }) }
}

async function issueOrReuse({ subject, record }: IssueOrReuseParams): Promise<CredentialGrantRecord> {
    const indexKey = getCredentialGrantIndexKey({ jobId: record.jobId, subject })
    const existingGrantId = await distributedStore.get<string>(indexKey)
    const existing = isNil(existingGrantId) ? null : await loadGrant(existingGrantId)
    if (!isNil(existing) && isReusable({ existing, record })) {
        return existing
    }
    const ttlSeconds = grantTtlSeconds()
    const grant: CredentialGrantRecord = {
        ...record,
        grantId: apId(),
        expiresAt: Date.now() + ttlSeconds * 1000,
    }
    await distributedStore.putBatch([
        { key: getCredentialGrantKey(grant.grantId), value: await encryptUtils.encryptObject(grant) },
        { key: indexKey, value: grant.grantId },
    ], ttlSeconds)
    return grant
}

function isReusable({ existing, record }: { existing: CredentialGrantRecord, record: IssueOrReuseParams['record'] }): boolean {
    const expiresSoon = existing.expiresAt - Date.now() < GRANT_REISSUE_WINDOW_MS
    const sameShape = JSON.stringify(existing.fields) === JSON.stringify(record.fields)
        && JSON.stringify(existing.allowedHosts) === JSON.stringify(record.allowedHosts)
        && existing.allowAnyHost === record.allowAnyHost
    return !expiresSoon && sameShape
}

function needsPieceAuth(value: AppConnectionValue): boolean {
    return value.type === AppConnectionType.CUSTOM_AUTH || value.type === AppConnectionType.OIDC
}

async function loadGrant(grantId: string): Promise<CredentialGrantRecord | null> {
    const encrypted = await distributedStore.get<EncryptedObject>(getCredentialGrantKey(grantId))
    if (isNil(encrypted)) {
        return null
    }
    return encryptUtils.decryptObject<CredentialGrantRecord>(encrypted)
}

async function currentStateOf({ grant, log }: { grant: CredentialGrantRecord, log: FastifyBaseLogger }): Promise<LiveGrantState> {
    const connection = await appConnectionService(log).getOne({
        projectId: grant.projectId,
        platformId: grant.platformId,
        externalId: grant.connectionExternalId,
    })
    if (isNil(connection)) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: {
                entityType: 'AppConnection',
                entityId: grant.connectionExternalId,
            },
        })
    }
    const resolved: AppConnection = {
        ...connection,
        value: await secretManagersService(log).resolveObject({
            value: connection.value,
            projectIds: [grant.projectId],
            platformId: grant.platformId,
            throwOnFailure: false,
        }),
    }
    return { value: resolved.value, ...await describeConnection({ connection: resolved, log }) }
}

async function loadPieceAuth({ connection, log }: { connection: AppConnection, log: FastifyBaseLogger }): Promise<PieceMetadataModel['auth']> {
    const { data: piece } = await tryCatch(() => pieceMetadataService(log).getOrThrow({
        name: connection.pieceName,
        version: connection.pieceVersion,
        platformId: connection.platformId,
    }))
    return piece?.auth
}

function grantTtlSeconds(): number {
    const longestJobTimeoutSeconds = Math.max(
        system.getNumberOrThrow(AppSystemProp.FLOW_TIMEOUT_SECONDS),
        system.getNumberOrThrow(AppSystemProp.TRIGGER_TIMEOUT_SECONDS),
        system.getNumberOrThrow(AppSystemProp.TRIGGER_HOOKS_TIMEOUT_SECONDS),
    )
    return longestJobTimeoutSeconds + system.getNumberOrThrow(AppSystemProp.CREDENTIAL_PROXY_GRANT_TTL_MARGIN_SECONDS)
}

const GRANT_REISSUE_WINDOW_MS = 5 * 60 * 1000

// TODO(SRE-306..SRE-313): these pieces sign requests or verify webhooks locally with the connection secret, or
// speak a non-HTTP protocol, so a placeholder cannot be substituted on the wire. They receive the real
// credentials until each one is handled.
const PIECES_DELIVERED_REAL_CREDENTIALS = new Set([
    '@activepieces/piece-amazon-bedrock',
    '@activepieces/piece-amazon-lambda',
    '@activepieces/piece-amazon-redshift',
    '@activepieces/piece-amazon-s3',
    '@activepieces/piece-amazon-secrets-manager',
    '@activepieces/piece-amazon-ses',
    '@activepieces/piece-amazon-sns',
    '@activepieces/piece-amazon-sqs',
    '@activepieces/piece-amazon-textract',
    '@activepieces/piece-apache-kafka',
    '@activepieces/piece-aws-bedrock',
    '@activepieces/piece-azure-blob-storage',
    '@activepieces/piece-azure-communication-services',
    '@activepieces/piece-backblaze',
    '@activepieces/piece-cloudinary',
    '@activepieces/piece-couchbase',
    '@activepieces/piece-docusign',
    '@activepieces/piece-duckdb',
    '@activepieces/piece-ghostcms',
    '@activepieces/piece-github',
    '@activepieces/piece-google-document-ai',
    '@activepieces/piece-google-workspace',
    '@activepieces/piece-imap',
    '@activepieces/piece-mailgun',
    '@activepieces/piece-metabase',
    '@activepieces/piece-microsoft-sql-server',
    '@activepieces/piece-mongodb',
    '@activepieces/piece-mysql',
    '@activepieces/piece-netsuite',
    '@activepieces/piece-oracle-database',
    '@activepieces/piece-postgres',
    '@activepieces/piece-rabbitmq',
    '@activepieces/piece-retell-ai',
    '@activepieces/piece-robolly',
    '@activepieces/piece-sftp',
    '@activepieces/piece-smtp',
    '@activepieces/piece-snowflake',
    '@activepieces/piece-twitter',
    '@activepieces/piece-vtiger',
    '@activepieces/piece-whatsapp',
    '@activepieces/piece-workable',
])

type IssueForConnectionParams = {
    connection: AppConnection
    projectId: string
    jobId: string
}

type ResolveParams = {
    grantId: string
    engineToken: string
}

type IssueOrReuseParams = {
    subject: string
    record: Omit<CredentialGrantRecord, 'grantId' | 'expiresAt'>
}

type ConnectionDescription = AllowedHosts & {
    fields: CredentialGrantField[]
}

type LiveGrantState = ConnectionDescription & {
    value: Record<string, unknown>
}
