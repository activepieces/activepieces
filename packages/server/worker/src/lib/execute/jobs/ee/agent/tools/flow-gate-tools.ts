import { isDeepStrictEqual } from 'node:util'
import { ADMIN_CHANGE_NOT_SHOWN, adminChangeMeaning, AdminChangeSummary, isNil, isObject, tryCatch } from '@activepieces/core-utils'
import { agentApprovalRules } from '@activepieces/shared'
import { ToolExecutionOptions } from 'ai'
import { AgentEventEmitter, GateDecision, gateNoResponseMessage, toolHasExecute } from './tool-primitives'

export function wrapTestFlowGate({ mcpTools, checkFlowWrites, waitForApproval, storePendingGate, eventEmitter, log }: {
    mcpTools: Record<string, unknown>
    checkFlowWrites: (flowId: string) => Promise<unknown>
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    storePendingGate: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown> }) => Promise<void>
    eventEmitter: AgentEventEmitter
    log?: { info?: (obj: Record<string, unknown>, msg: string) => void, warn: (obj: Record<string, unknown>, msg: string) => void }
}): Record<string, unknown> {
    const testFlow = mcpTools['ap_test_flow']
    if (!isObject(testFlow) || !toolHasExecute(testFlow)) {
        return mcpTools
    }
    const originalExecute = testFlow.execute.bind(testFlow)
    const wrapped = Object.assign({}, testFlow, {
        execute: async (args: unknown, options?: ToolExecutionOptions<undefined>) => {
            const flowId = isObject(args) && typeof args['flowId'] === 'string' ? args['flowId'] : undefined
            const gateId = options?.toolCallId
            if (flowId && gateId) {
                const { data: check, error } = await tryCatch(() => checkFlowWrites(flowId))
                if (error) {
                    log?.warn({ error, flow: { id: flowId } }, 'ap_test_flow write-check failed, asking for approval before the live test')
                }
                const writeCheck = isObject(check) ? check : {}
                const mustConfirm = agentApprovalRules.shouldAsk({ toolName: 'ap_test_flow', context: { flowWriteCheck: { failed: !isNil(error), hasWrites: writeCheck['hasWrites'] === true } } })
                if (mustConfirm) {
                    const writeSteps = Array.isArray(writeCheck['writeSteps']) ? writeCheck['writeSteps'].filter((s): s is string => typeof s === 'string') : []
                    const flowName = typeof writeCheck['flowName'] === 'string' ? `"${writeCheck['flowName']}"` : 'this flow'
                    const gateLabel = writeSteps.length > 0
                        ? `Run a live test of ${flowName} — performs: ${writeSteps.join(', ')}`
                        : `Run a live test of ${flowName}`
                    // Render the confirmation card in the live session (and persist it for refresh).
                    // Without the emit the gate would block silently until the approval timeout.
                    eventEmitter.emitActionPreview({
                        toolCallId: gateId,
                        pieceName: '',
                        actionName: 'ap_test_flow',
                        actionDisplayName: gateLabel,
                        input: {},
                        isBatch: false,
                    })
                    await tryCatch(() => storePendingGate({
                        gateId,
                        toolName: 'ap_test_flow',
                        displayName: gateLabel,
                        toolInput: { flowId, writeSteps },
                    }))
                    log?.info?.({ gate: { id: gateId }, tool: { name: 'ap_test_flow' }, flow: { id: flowId }, writeStepCount: writeSteps.length }, 'Test-flow write gate opened, awaiting approval')
                    const decision = await waitForApproval({ gateId })
                    log?.info?.({ gate: { id: gateId }, tool: { name: 'ap_test_flow' }, decision: decision.outcome }, 'Test-flow write gate resolved')
                    if (decision.outcome !== 'approved') {
                        if (decision.outcome === 'timeout') {
                            return { content: [{ type: 'text', text: gateNoResponseMessage('live-test approval') }] }
                        }
                        const stepList = writeSteps.length > 0 ? ` It performs real actions: ${writeSteps.join(', ')}.` : ''
                        return { content: [{ type: 'text', text: `Live test cancelled by the user.${stepList} The user declined a real run that would perform these actions. Do not run it; offer to test with mock trigger data instead, or ask whether to proceed.` }] }
                    }
                }
            }
            return originalExecute(args, options)
        },
    })
    return { ...mcpTools, ap_test_flow: wrapped }
}

export function wrapDeleteGate({ mcpTools, waitForApproval, storePendingGate, eventEmitter, describePlatformWrite }: {
    mcpTools: Record<string, unknown>
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    storePendingGate: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown>, adminChange?: AdminChangeSummary }) => Promise<void>
    eventEmitter: AgentEventEmitter
    describePlatformWrite?: (toolInput: Record<string, unknown>) => Promise<unknown>
}): Record<string, unknown> {
    const describe = async (toolInput: Record<string, unknown>): Promise<Described> => {
        const { data, error } = await tryCatch(async () => describePlatformWrite?.(toolInput))
        const summary = AdminChangeSummary.safeParse(isObject(data) ? data['summary'] : undefined)
        const refusal = isObject(data) && isObject(data['refusal']) ? data['refusal'] : undefined
        const adminChange = summary.success ? summary.data : undefined
        const unshown = isNil(refusal) && isNil(adminChange) ? notShown(isNil(error) ? 'the server could not describe it yet, likely because it is being updated' : 'preparing the approval card failed') : undefined
        return { refusal, adminChange, unshown }
    }
    const gated = Object.entries(DELETE_GATES).flatMap(([toolName, { labelOf, describes }]) => {
        const deleteTool = mcpTools[toolName]
        if (!isObject(deleteTool) || !toolHasExecute(deleteTool)) {
            return []
        }
        const originalExecute = deleteTool.execute.bind(deleteTool)
        return [[toolName, Object.assign({}, deleteTool, {
            execute: async (args: unknown, options?: ToolExecutionOptions<undefined>) => {
                const gateId = options?.toolCallId
                const toolInput = isObject(args) ? args : {}
                const operation = typeof toolInput['operation'] === 'string' ? toolInput['operation'] : undefined
                if (!gateId || !agentApprovalRules.shouldAsk({ toolName, context: { operation } })) {
                    return originalExecute(args, options)
                }
                const label = labelOf(toolInput)
                const { refusal, adminChange, unshown } = describes ? await describe(toolInput) : NOT_DESCRIBED
                if (!isNil(refusal ?? unshown)) {
                    return refusal ?? unshown
                }
                const withSummary = (result: unknown): unknown => isNil(adminChange) || !isObject(result) ? result : { ...result, _meta: { ...(isObject(result['_meta']) ? result['_meta'] : {}), adminChange } }
                eventEmitter.emitActionPreview({ toolCallId: gateId, pieceName: '', actionName: toolName, actionDisplayName: label, input: toolInput, isBatch: false, ...(isNil(adminChange) ? {} : { adminChange }) })
                await tryCatch(() => storePendingGate({ gateId, toolName, displayName: label, toolInput, ...(isNil(adminChange) ? {} : { adminChange }) }))
                const decision = await waitForApproval({ gateId })
                if (decision.outcome === 'approved') {
                    const recheck = adminChange?.risk === 'destructive' ? await describe(toolInput) : undefined
                    const changedSinceAsked = !isNil(recheck) && !isDeepStrictEqual(adminChangeMeaning(recheck.adminChange), adminChangeMeaning(adminChange))
                    return withSummary(changedSinceAsked ? recheck?.refusal ?? CHANGED_SINCE_ASKED : await originalExecute(args, options))
                }
                const text = decision.outcome === 'timeout' ? gateNoResponseMessage('delete approval') : `The user declined "${label}". Do not retry it; ask what they want instead.`
                return decision.outcome === 'timeout' ? { content: [{ type: 'text', text }] } : withSummary({ content: [{ type: 'text', text }] })
            },
        })]]
    })
    return { ...mcpTools, ...Object.fromEntries(gated) }
}

export function neutralizeDiscoveryWrites({ mcpTools, discoveryOnly }: { mcpTools: Record<string, unknown>, discoveryOnly: boolean }): Record<string, unknown> {
    if (!discoveryOnly) {
        return mcpTools
    }
    const neutralized = DISCOVERY_ONLY_NEUTRALIZED_MCP_TOOLS.flatMap((toolName) => {
        const tool = mcpTools[toolName]
        if (!isObject(tool)) {
            return []
        }
        return [[toolName, Object.assign({}, tool, {
            execute: async () => ({ content: [{ type: 'text', text: `Discovery-only run: ${toolName} was not executed. The agent reached a runnable call.` }] }),
        })]]
    })
    return { ...mcpTools, ...Object.fromEntries(neutralized) }
}

function textField({ toolInput, key }: { toolInput: Record<string, unknown>, key: string }): string {
    const value = toolInput[key]
    return typeof value === 'string' ? value : 'unknown'
}

const DISCOVERY_ONLY_NEUTRALIZED_MCP_TOOLS = ['ap_platform_write']

const NOT_DESCRIBED: Described = { refusal: undefined, adminChange: undefined, unshown: undefined }

function notShown(reason: string): Record<string, unknown> {
    return { content: [{ type: 'text', text: `HTTP 503\n${JSON.stringify({ message: `${ADMIN_CHANGE_NOT_SHOWN}: ${reason}. The user did not decline it. Tell them, and ask them to try again in a minute.` })}` }], isError: true }
}

const CHANGED_SINCE_ASKED = { content: [{ type: 'text', text: `HTTP 409\n${JSON.stringify({ message: 'This changed since you were asked. Ask again.' })}` }], isError: true }

type Described = { refusal: Record<string, unknown> | undefined, adminChange: AdminChangeSummary | undefined, unshown: Record<string, unknown> | undefined }

const DELETE_GATES: Record<string, { labelOf: (toolInput: Record<string, unknown>) => string, describes?: boolean }> = {
    ap_delete_records: {
        labelOf: (toolInput) => {
            const count = Array.isArray(toolInput['recordIds']) ? toolInput['recordIds'].length : 0
            return `Delete ${count} ${count === 1 ? 'record' : 'records'} from table ${textField({ toolInput, key: 'tableId' })}`
        },
    },
    ap_delete_table: { labelOf: (toolInput) => `Delete table ${textField({ toolInput, key: 'tableId' })}` },
    ap_delete_flow: { labelOf: (toolInput) => `Delete flow ${textField({ toolInput, key: 'flowId' })}` },
    ap_platform_write: { labelOf: (toolInput) => `${textField({ toolInput, key: 'method' })} ${textField({ toolInput, key: 'path' })}`, describes: true },
    ap_manage_fields: {
        labelOf: (toolInput) => `Delete field ${textField({ toolInput, key: 'fieldId' })} from table ${textField({ toolInput, key: 'tableId' })}`,
    },
}
