import { AdminChangeSummary, isNil } from '@activepieces/core-utils'
import { AgentAbortReason } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { distributedStore } from '../../database/redis-connections'
import { pubsub } from '../../helper/pubsub'

const GATE_TTL_SECONDS = 15 * 60
const CANCEL_TTL_SECONDS = 2 * 60 * 60

const CONNECTION_STORE_TTL_SECONDS = 24 * 60 * 60
const KEY_PREFIX = 'tool-approval-decision:v2:'
const CHANNEL_PREFIX = 'tool-approval:'
const CANCEL_KEY_PREFIX = 'chat-cancel:'
const AVAILABLE_CONNECTIONS_PREFIX = 'chat-conn-avail:'
const SELECTED_CONNECTION_PREFIX = 'chat-conn-sel:'
const PENDING_GATE_PREFIX = 'chat-pending-gate:v2:'

function decisionKey(gateId: string): string {
    return `${KEY_PREFIX}${gateId}`
}

function channelName(gateId: string): string {
    return `${CHANNEL_PREFIX}${gateId}`
}

async function resolveGate({ gateId, approved, payload, log }: { gateId: string, approved: boolean, payload?: Record<string, unknown>, log?: FastifyBaseLogger }): Promise<void> {
    // Bind the decision to the exact inputs the user saw in the preview, so a consumer can verify
    // the action it's about to run matches what was approved (not a different payload reusing the id).
    const conversationId = await distributedStore.get<string>(`${PENDING_GATE_PREFIX}gate:${gateId}`)
    const pendingGate = conversationId ? (await readPendingGates({ conversationId }))[gateId] : undefined
    const approvedInput = pendingGate?.toolInput
    const decision: GateDecision = { approved, payload, approvedInput, approvedToolName: pendingGate?.toolName, approvedConversationId: conversationId ?? undefined, approvedRunId: pendingGate?.runId }
    const wasSet = await distributedStore.putIfAbsent(decisionKey(gateId), decision, GATE_TTL_SECONDS)
    if (wasSet) {
        await pubsub.publish(channelName(gateId), JSON.stringify({ approved, payload }))
        if (conversationId) {
            await distributedStore.removeField(`${PENDING_GATE_PREFIX}${conversationId}`, gateId)
            await distributedStore.delete(`${PENDING_GATE_PREFIX}gate:${gateId}`)
        }
        log?.info({ gate: { id: gateId }, decision: approved ? 'approved' : 'denied' }, '[agentApprovalGate] Gate decided')
    }
    else {
        log?.info({ gate: { id: gateId } }, '[agentApprovalGate] Gate decision ignored (already decided)')
    }
}

async function checkDecision({ gateId }: { gateId: string }): Promise<GateDecision | 'pending'> {
    const raw = await distributedStore.get<GateDecision>(decisionKey(gateId))
    if (!raw) return 'pending'
    return { approved: raw.approved === true, payload: raw.payload, approvedInput: raw.approvedInput, approvedToolName: raw.approvedToolName, approvedConversationId: raw.approvedConversationId, approvedRunId: raw.approvedRunId }
}

async function consumeApproval({ gateId }: { gateId: string }): Promise<boolean> {
    return distributedStore.putIfAbsent(`${decisionKey(gateId)}:consumed`, true, GATE_TTL_SECONDS)
}

async function waitForDecision({ gateId, timeoutMs }: { gateId: string, timeoutMs: number }): Promise<GateDecision | 'pending'> {
    const channel = channelName(gateId)

    return new Promise<GateDecision | 'pending'>((resolve) => {
        let settled = false

        const listener = (message: string): void => {
            try {
                const parsed = JSON.parse(message)
                settle({ approved: parsed.approved === true, payload: parsed.payload })
            }
            catch {
                settle('pending')
            }
        }

        const settle = (result: GateDecision | 'pending'): void => {
            if (settled) return
            settled = true
            clearTimeout(timeout)
            void pubsub.unsubscribe(channel, listener)
            resolve(result)
        }

        const timeout = setTimeout(() => settle('pending'), timeoutMs)

        // Subscribe first, then check — eliminates the race where resolveGate
        // publishes between a check and a subscribe
        void pubsub.subscribe(channel, listener).then(async () => {
            const existing = await checkDecision({ gateId })
            if (existing !== 'pending') {
                settle(existing)
            }
        })
    })
}

function cancelKey({ conversationId, runId }: { conversationId: string, runId?: string }): string {
    return runId ? `${CANCEL_KEY_PREFIX}${conversationId}:${runId}` : `${CANCEL_KEY_PREFIX}${conversationId}`
}

async function requestCancel({ conversationId, runId, reason }: { conversationId: string, runId?: string, reason: AgentAbortReason }): Promise<void> {
    const keys = runId ? [cancelKey({ conversationId }), cancelKey({ conversationId, runId })] : [cancelKey({ conversationId })]
    await Promise.all(keys.map((key) => distributedStore.put(key, { cancelled: true, reason }, CANCEL_TTL_SECONDS)))
}

async function getCancel({ conversationId, runId }: { conversationId: string, runId?: string }): Promise<{ reason?: string } | null> {
    return distributedStore.get<{ reason?: string }>(cancelKey({ conversationId, runId }))
}

async function clearCancel({ conversationId }: { conversationId: string }): Promise<void> {
    await distributedStore.delete(`${CANCEL_KEY_PREFIX}${conversationId}`)
}

async function storeAvailableConnections({ conversationId, pieceName, connections }: {
    conversationId: string
    pieceName: string
    connections: StoredConnection[]
}): Promise<void> {
    await distributedStore.put(`${AVAILABLE_CONNECTIONS_PREFIX}${conversationId}:${pieceName}`, connections, CONNECTION_STORE_TTL_SECONDS)
}

async function getAvailableConnections({ conversationId, pieceName }: {
    conversationId: string
    pieceName: string
}): Promise<StoredConnection[]> {
    return await distributedStore.get<StoredConnection[]>(`${AVAILABLE_CONNECTIONS_PREFIX}${conversationId}:${pieceName}`) ?? []
}

async function storeSelectedConnection({ conversationId, pieceName, externalId, label, projectId }: {
    conversationId: string
    pieceName: string
    externalId: string
    label: string
    projectId: string
}): Promise<void> {
    await distributedStore.put(`${SELECTED_CONNECTION_PREFIX}${conversationId}:${pieceName}`, { externalId, label, projectId }, CONNECTION_STORE_TTL_SECONDS)
}

async function getSelectedConnection({ conversationId, pieceName }: {
    conversationId: string
    pieceName: string
}): Promise<SelectedConnection | null> {
    return distributedStore.get<SelectedConnection>(`${SELECTED_CONNECTION_PREFIX}${conversationId}:${pieceName}`)
}

async function storePendingGate({ conversationId, gate }: {
    conversationId: string
    gate: PendingGate
}): Promise<void> {
    await Promise.all([
        distributedStore.merge(`${PENDING_GATE_PREFIX}${conversationId}`, { [gate.gateId]: gate }, GATE_TTL_SECONDS),
        distributedStore.put(`${PENDING_GATE_PREFIX}gate:${gate.gateId}`, conversationId, GATE_TTL_SECONDS),
    ])
}

async function readPendingGates({ conversationId }: { conversationId: string }): Promise<Record<string, PendingGate>> {
    return await distributedStore.hgetJson<Record<string, PendingGate>>(`${PENDING_GATE_PREFIX}${conversationId}`) ?? {}
}

async function getPendingGates({ conversationId }: { conversationId: string }): Promise<PendingGate[]> {
    return Object.values(await readPendingGates({ conversationId }))
}

async function getActiveGate({ conversationId, activeRunId }: { conversationId: string, activeRunId: string | null }): Promise<PendingGate | null> {
    const gates = await getPendingGates({ conversationId })
    return gates.find((gate) => isNil(gate.runId) || isNil(activeRunId) || gate.runId === activeRunId) ?? null
}

async function conversationIdForGate({ gateId }: { gateId: string }): Promise<string | null> {
    return distributedStore.get<string>(`${PENDING_GATE_PREFIX}gate:${gateId}`)
}

async function clearPendingGate({ conversationId }: { conversationId: string }): Promise<void> {
    await distributedStore.delete(`${PENDING_GATE_PREFIX}${conversationId}`)
}

export const agentApprovalGate = {
    resolveGate,
    checkDecision,
    consumeApproval,
    waitForDecision,
    requestCancel,
    getCancel,
    clearCancel,
    storeAvailableConnections,
    getAvailableConnections,
    storeSelectedConnection,
    getSelectedConnection,
    storePendingGate,
    getPendingGates,
    getActiveGate,
    conversationIdForGate,
    clearPendingGate,
}

type GateDecision = {
    approved: boolean
    payload?: Record<string, unknown>
    approvedInput?: Record<string, unknown>
    approvedToolName?: string
    approvedConversationId?: string
    approvedRunId?: string
}

type StoredConnection = {
    externalId: string
    label: string
    projectId: string
    project: string
    status: string
    grantedScopes: string[]
    updated?: string
}

type SelectedConnection = Pick<StoredConnection, 'externalId' | 'label' | 'projectId'>

type PendingGate = {
    gateId: string
    toolName: string
    displayName: string
    toolInput: Record<string, unknown>
    runId?: string
    taskTitle?: string
    adminChange?: AdminChangeSummary
}
