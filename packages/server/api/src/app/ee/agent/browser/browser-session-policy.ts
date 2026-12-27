import { ActivepiecesAiConsumerSource, AiCallContext, AiChargeBasis, isNil } from '@activepieces/core-utils'
import { BrowserController, BrowserSessionEndReason, BrowserSessionState, BrowserSessionStatus, browserSessionUtils, GetOrCreateBrowserSessionOutcome, GetOrCreateBrowserSessionResponse, ReportAiUsageRequest } from '@activepieces/shared'
import dayjs from 'dayjs'
import { ResolvedBrowserConnection } from './browser-connection-service'
import { BrowserSessionOwner, BrowserSessionRecord } from './browser-session-store'
import { BrowserProviderRates } from './providers/browser-provider'

function newRecord({ owner, conversation, resolved, providerSession, allowedSites, usage, now }: NewRecordParams): BrowserSessionRecord {
    const { connection } = resolved
    return {
        owner,
        platformId: conversation.platformId,
        projectId: conversation.projectId,
        userId: conversation.userId,
        connectionId: connection.id,
        connectionScope: connection.scope,
        provider: connection.provider,
        providerSessionId: providerSession.providerSessionId,
        cdpUrl: providerSession.cdpUrl,
        controller: BrowserController.AGENT,
        handedBack: false,
        idleTimeoutMinutes: connection.idleTimeoutMinutes,
        maxDurationMinutes: connection.maxDurationMinutes,
        idleDeadline: now.add(connection.idleTimeoutMinutes, 'minute').toISOString(),
        maxDeadline: now.add(connection.maxDurationMinutes, 'minute').toISOString(),
        lastAgentToolCallAt: now.toISOString(),
        allowedDomains: allowedSitesOf(allowedSites),
        profileId: null,
        previewTokenId: null,
        previewMode: null,
        usage,
        createdAt: now.toISOString(),
    }
}

function allowedSitesOf(sites: string[] | null): string[] | null {
    if (isNil(sites)) {
        return null
    }
    const normalized = browserSessionUtils.normalizeAllowedSites({ sites })
    return normalized.length === 0 ? null : normalized
}

function expiredReason({ record, now }: { record: BrowserSessionRecord, now: dayjs.Dayjs }): BrowserSessionEndReason | null {
    if (now.isAfter(dayjs(record.maxDeadline))) {
        return BrowserSessionEndReason.MAX_DURATION
    }
    if (!isNil(record.idleDeadline) && now.isAfter(dayjs(record.idleDeadline))) {
        return BrowserSessionEndReason.IDLE_TIMEOUT
    }
    return null
}

function touched({ record, now }: { record: BrowserSessionRecord, now: dayjs.Dayjs }): BrowserSessionRecord {
    return {
        ...record,
        lastAgentToolCallAt: now.toISOString(),
        idleDeadline: now.add(record.idleTimeoutMinutes, 'minute').toISOString(),
    }
}

function withController({ record, controller, now }: { record: BrowserSessionRecord, controller: BrowserController, now: dayjs.Dayjs }): BrowserSessionRecord {
    if (record.controller === controller) {
        return record
    }
    if (controller === BrowserController.USER) {
        return withUserControlExtended({ record: { ...record, controller, handedBack: false, takenOver: true }, now })
    }
    return { ...touched({ record, now }), controller, handedBack: true }
}

function withUserControlExtended({ record, now }: { record: BrowserSessionRecord, now: dayjs.Dayjs }): BrowserSessionRecord {
    if (record.controller !== BrowserController.USER) {
        return record
    }
    return { ...record, idleDeadline: now.add(USER_CONTROL_IDLE_MINUTES, 'minute').toISOString() }
}

function billedEnd({ record, endedAt }: { record: BrowserSessionRecord, endedAt: dayjs.Dayjs }): dayjs.Dayjs {
    const deadlines = [dayjs(record.maxDeadline), ...(isNil(record.idleDeadline) ? [] : [dayjs(record.idleDeadline)])]
    return deadlines.reduce((earliest, deadline) => deadline.isBefore(earliest) ? deadline : earliest, endedAt)
}

function sessionCostUsd({ rates, startedAt, endedAt }: { rates: BrowserProviderRates, startedAt: dayjs.Dayjs, endedAt: dayjs.Dayjs }): number {
    const billedMinutes = Math.max(1, Math.ceil(endedAt.diff(startedAt, 'second') / 60))
    return billedMinutes * rates.browserHourUsd / 60 + rates.perSessionUsd
}

function usageCharge({ record, rates, endedAt }: { record: BrowserSessionRecord, rates: BrowserProviderRates, endedAt: dayjs.Dayjs }): ReportAiUsageRequest {
    return {
        billing: {
            source: ActivepiecesAiConsumerSource.CHAT,
            platformId: record.platformId,
            projectId: record.projectId,
            conversationId: record.owner.id,
            context: record.usage,
        },
        provider: record.provider,
        modelId: BROWSER_SESSION_MODEL_ID,
        idempotencyKey: `browserSession:${record.providerSessionId}`,
        usage: { type: AiChargeBasis.USAGE_ONLY },
        observedCostUsd: sessionCostUsd({ rates, startedAt: dayjs(record.createdAt), endedAt: billedEnd({ record, endedAt }) }),
    }
}

function runningStatus({ record, readOnlyPreview }: { record: BrowserSessionRecord, readOnlyPreview: boolean }): BrowserSessionStatus {
    return {
        state: BrowserSessionState.RUNNING,
        provider: record.provider,
        controller: record.controller,
        handedBack: record.handedBack,
        readOnlyPreview,
        idleDeadline: record.idleDeadline,
        maxDeadline: record.maxDeadline,
    }
}

function readyResponse({ record, cdpHostSuffixes, created }: { record: BrowserSessionRecord, cdpHostSuffixes: readonly string[], created: boolean }): GetOrCreateBrowserSessionResponse {
    return {
        outcome: GetOrCreateBrowserSessionOutcome.READY,
        cdpUrl: record.cdpUrl,
        cdpHostSuffixes: [...cdpHostSuffixes],
        allowedDomains: record.allowedDomains,
        created,
    }
}

function sessionLimits({ connection, requested }: { connection: SessionLimits, requested: Partial<SessionLimits> }): SessionLimits {
    const maxDurationMinutes = lowerOf({ configured: connection.maxDurationMinutes, requested: requested.maxDurationMinutes })
    const idleTimeoutMinutes = Math.min(lowerOf({ configured: connection.idleTimeoutMinutes, requested: requested.idleTimeoutMinutes }), maxDurationMinutes)
    return { idleTimeoutMinutes, maxDurationMinutes }
}

function lowerOf({ configured, requested }: { configured: number, requested: number | undefined }): number {
    if (isNil(requested) || !Number.isInteger(requested) || requested < 1) {
        return configured
    }
    return Math.min(configured, requested)
}

export const browserSessionPolicy = {
    sessionLimits,
    newRecord,
    expiredReason,
    touched,
    withController,
    withUserControlExtended,
    billedEnd,
    sessionCostUsd,
    usageCharge,
    runningStatus,
    readyResponse,
}

export const USER_CONTROL_IDLE_MINUTES = 30
export const BROWSER_SESSION_MODEL_ID = 'browser-session'

type NewRecordParams = {
    owner: BrowserSessionOwner
    conversation: { platformId: string, projectId: string | null, userId: string }
    resolved: ResolvedBrowserConnection
    providerSession: { providerSessionId: string, cdpUrl: string }
    allowedSites: string[] | null
    usage: AiCallContext
    now: dayjs.Dayjs
}

type SessionLimits = {
    idleTimeoutMinutes: number
    maxDurationMinutes: number
}
