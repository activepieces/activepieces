import { AiCallContext, isNil } from '@activepieces/core-utils'
import { BrowserConnectionScope, BrowserController, BrowserProvider, BrowserSessionEndReason, BrowserViewerMode, ReportAiUsageRequest } from '@activepieces/shared'
import { distributedStore } from '../../../database/redis-connections'

async function get(owner: BrowserSessionOwner): Promise<BrowserSessionRecord | null> {
    return distributedStore.get<BrowserSessionRecord>(recordKey(owner))
}

async function put(record: BrowserSessionRecord): Promise<void> {
    const ttlSeconds = record.maxDurationMinutes * 60 + RECORD_TTL_MARGIN_SECONDS
    await Promise.all([
        distributedStore.put(recordKey(record.owner), record, ttlSeconds),
        reserve({ owner: record.owner, connectionId: record.connectionId, platformId: record.platformId, userId: record.userId }),
    ])
}

async function reserve({ owner, connectionId, platformId, userId }: BrowserSessionReservation): Promise<void> {
    const indexEntry = { [ownerKey(owner)]: { connectionId, platformId, userId } }
    await Promise.all([
        distributedStore.merge(userIndexKey({ platformId, userId }), indexEntry),
        distributedStore.merge(platformIndexKey(platformId), indexEntry),
        distributedStore.merge(ALL_INDEX_KEY, indexEntry),
    ])
}

async function remove(record: BrowserSessionRecord): Promise<void> {
    const ownerField = ownerKey(record.owner)
    await Promise.all([
        distributedStore.delete(recordKey(record.owner)),
        distributedStore.removeField(userIndexKey({ platformId: record.platformId, userId: record.userId }), ownerField),
        distributedStore.removeField(platformIndexKey(record.platformId), ownerField),
        distributedStore.removeField(ALL_INDEX_KEY, ownerField),
    ])
}

async function getTombstone(owner: BrowserSessionOwner): Promise<BrowserSessionTombstone | null> {
    return distributedStore.get<BrowserSessionTombstone>(tombstoneKey(owner))
}

async function putTombstone({ owner, tombstone }: { owner: BrowserSessionOwner, tombstone: BrowserSessionTombstone }): Promise<void> {
    await distributedStore.put(tombstoneKey(owner), tombstone, TOMBSTONE_TTL_SECONDS)
}

async function deleteTombstone(owner: BrowserSessionOwner): Promise<void> {
    await distributedStore.delete(tombstoneKey(owner))
}

async function listOwners({ index }: { index: BrowserSessionIndex }): Promise<IndexedOwner[]> {
    const entries = await distributedStore.hgetJson<Record<string, IndexEntry>>(indexKeyFor(index)) ?? {}
    return Object.entries(entries).flatMap(([field, value]) => {
        const owner = parseOwnerKey(field)
        return isNil(owner) ? [] : [{ owner, connectionId: value.connectionId, platformId: value.platformId ?? null, userId: value.userId ?? null }]
    })
}

async function removeFromIndexes(indexed: IndexedOwner): Promise<void> {
    const ownerField = ownerKey(indexed.owner)
    await Promise.all([
        distributedStore.removeField(ALL_INDEX_KEY, ownerField),
        ...(isNil(indexed.platformId) ? [] : [distributedStore.removeField(platformIndexKey(indexed.platformId), ownerField)]),
        ...(isNil(indexed.platformId) || isNil(indexed.userId) ? [] : [distributedStore.removeField(userIndexKey({ platformId: indexed.platformId, userId: indexed.userId }), ownerField)]),
    ])
}

async function putPendingCharge({ id, charge }: { id: string, charge: ReportAiUsageRequest }): Promise<void> {
    await distributedStore.merge(PENDING_CHARGES_KEY, { [id]: charge }, PENDING_CHARGES_TTL_SECONDS)
}

async function listPendingCharges(): Promise<Record<string, ReportAiUsageRequest>> {
    return await distributedStore.hgetJson<Record<string, ReportAiUsageRequest>>(PENDING_CHARGES_KEY) ?? {}
}

async function removePendingCharge(id: string): Promise<void> {
    await distributedStore.removeField(PENDING_CHARGES_KEY, id)
}

async function putOwnedSession({ providerSessionId, owned }: { providerSessionId: string, owned: OwnedProviderSession }): Promise<void> {
    await distributedStore.merge(OWNED_SESSIONS_KEY, { [providerSessionId]: owned }, OWNED_SESSIONS_TTL_SECONDS)
}

async function listOwnedSessions(): Promise<Record<string, OwnedProviderSession>> {
    return await distributedStore.hgetJson<Record<string, OwnedProviderSession>>(OWNED_SESSIONS_KEY) ?? {}
}

async function removeOwnedSession(providerSessionId: string): Promise<void> {
    await distributedStore.removeField(OWNED_SESSIONS_KEY, providerSessionId)
}

async function putFlowRunPointer({ flowRunId, conversationId, ttlSeconds }: { flowRunId: string, conversationId: string, ttlSeconds: number }): Promise<void> {
    await distributedStore.put(flowRunPointerKey(flowRunId), conversationId, ttlSeconds + TOMBSTONE_TTL_SECONDS)
}

async function getFlowRunPointer(flowRunId: string): Promise<string | null> {
    return distributedStore.get<string>(flowRunPointerKey(flowRunId))
}

function lockKey(owner: BrowserSessionOwner): string {
    return `${KEY_PREFIX}:lock:${ownerKey(owner)}`
}

function platformLockKey(platformId: string): string {
    return `${KEY_PREFIX}:lock:platform:${platformId}`
}

export const browserSessionStore = {
    get,
    put,
    reserve,
    remove,
    getTombstone,
    putTombstone,
    deleteTombstone,
    listOwners,
    removeFromIndexes,
    putPendingCharge,
    listPendingCharges,
    removePendingCharge,
    putFlowRunPointer,
    getFlowRunPointer,
    putOwnedSession,
    listOwnedSessions,
    removeOwnedSession,
    lockKey,
    platformLockKey,
}

function recordKey(owner: BrowserSessionOwner): string {
    return `${KEY_PREFIX}:record:${ownerKey(owner)}`
}

function flowRunPointerKey(flowRunId: string): string {
    return `${KEY_PREFIX}:flow-run:${flowRunId}`
}

function tombstoneKey(owner: BrowserSessionOwner): string {
    return `${KEY_PREFIX}:tombstone:${ownerKey(owner)}`
}

function userIndexKey({ platformId, userId }: { platformId: string, userId: string }): string {
    return `${KEY_PREFIX}:idx:user:${platformId}:${userId}`
}

function platformIndexKey(platformId: string): string {
    return `${KEY_PREFIX}:idx:platform:${platformId}`
}

function indexKeyFor(index: BrowserSessionIndex): string {
    switch (index.type) {
        case 'user':
            return userIndexKey({ platformId: index.platformId, userId: index.userId })
        case 'platform':
            return platformIndexKey(index.platformId)
        case 'all':
            return ALL_INDEX_KEY
    }
}

function ownerKey(owner: BrowserSessionOwner): string {
    return `${owner.type}:${owner.id}`
}

function parseOwnerKey(field: string): BrowserSessionOwner | null {
    const [type, id] = field.split(':')
    if (type !== 'conversation' || isNil(id) || id.length === 0) {
        return null
    }
    return { type, id }
}

const KEY_PREFIX = 'browser-session:v1'
const ALL_INDEX_KEY = `${KEY_PREFIX}:idx:all`
const TOMBSTONE_TTL_SECONDS = 24 * 60 * 60
const PENDING_CHARGES_KEY = `${KEY_PREFIX}:pending-charges`
const PENDING_CHARGES_TTL_SECONDS = 7 * 24 * 60 * 60
const RECORD_TTL_MARGIN_SECONDS = 60 * 60
const OWNED_SESSIONS_KEY = `${KEY_PREFIX}:owned`
const OWNED_SESSIONS_TTL_SECONDS = 7 * 24 * 60 * 60

export type BrowserSessionOwner = {
    type: 'conversation'
    id: string
}

export type BrowserSessionRecord = {
    owner: BrowserSessionOwner
    platformId: string
    projectId: string | null
    userId: string
    connectionId: string
    connectionScope: BrowserConnectionScope
    provider: BrowserProvider
    providerSessionId: string
    cdpUrl: string
    controller: BrowserController
    handedBack: boolean
    takenOver?: boolean
    idleTimeoutMinutes: number
    maxDurationMinutes: number
    idleDeadline: string | null
    maxDeadline: string
    lastAgentToolCallAt: string
    allowedDomains: string[] | null
    profileId: string | null
    previewTokenId: string | null
    previewMode: BrowserViewerMode | null
    usage: AiCallContext
    createdAt: string
}

export type BrowserSessionReservation = {
    owner: BrowserSessionOwner
    connectionId: string
    platformId: string
    userId: string
}

export type OwnedProviderSession = {
    platformId: string
    connectionId: string
    provider: BrowserProvider
    createdAt: string
}

export type BrowserSessionTombstone = {
    reason: BrowserSessionEndReason
    endedAt: string
}

export type BrowserSessionIndex =
    | { type: 'user', platformId: string, userId: string }
    | { type: 'platform', platformId: string }
    | { type: 'all' }

export type IndexedOwner = {
    owner: BrowserSessionOwner
    connectionId: string
    platformId: string | null
    userId: string | null
}

type IndexEntry = {
    connectionId: string
    platformId?: string
    userId?: string
}
