import { isNil, isObject, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { largeResultUtils } from '@activepieces/server-utils'
import { ActionPreviewEvent, agentApprovalRules, agentReceiptTitle, agentToolClassification, BROWSER_PLATFORM_TOOLS, BROWSER_REOPEN_ACTION_NAME } from '@activepieces/shared'
import { tool, ToolExecutionOptions, ToolSet } from 'ai'
import { z } from 'zod'
import { executeBatchAction, MAX_BATCH_SIZE, MAX_IDENTICAL_ACTION_FAILURES } from './configured-tools'
import { AgentEventEmitter, cardTitleFields, extractUserFacingError, GateDecision, gateNoResponseMessage, isMissingConnectionResult, isSuccessResult, normalizePieceName, receiptTitleFields, stableStringify, TaintState } from './tool-primitives'

export function createProgressGuard() {
    const failureCounts = new Map<string, number>()
    const succeededWrites = new Set<string>()
    const missingConnectionCounts = new Map<string, number>()

    const actionKey = ({ pieceName, actionName, input }: { pieceName: string, actionName: string, input: unknown }): string =>
        `${pieceName}::${actionName}::${stableStringify(input ?? {})}`

    const failureBreakerText = (actionName: string): string =>
        `✋ This exact ${actionName} call has already failed ${MAX_IDENTICAL_ACTION_FAILURES} times with the same input — it was NOT retried. Stop repeating it. Either change the input based on the error, call ap_get_piece_props to get the correct schema, or tell the user plainly what's blocking. Do not re-send the identical request.`

    const duplicateWriteText = (actionName: string): string =>
        `✋ This exact action already ran successfully earlier in this turn (${actionName}) — it was NOT run again to avoid a duplicate side effect. Treat it as done; only repeat it if the user explicitly asks or the input changes.`

    return {
        checkPieceConnection: ({ pieceName, inputs }: { pieceName: string, inputs: Record<string, unknown>[] }): { content: { type: string, text: string }[] } | null => {
            if ((missingConnectionCounts.get(normalizePieceName(pieceName)) ?? 0) < MAX_MISSING_CONNECTION_FAILURES) {
                return null
            }
            if (inputs.length > 0 && inputs.every(hasAuthInput)) {
                return null
            }
            return { content: [{ type: 'text', text: `✋ Not run. Stop calling ${pieceName} actions until ap_show_connection_picker returns selected, or tell the user you need the account.` }] }
        },
        recordConnectionResult: ({ pieceName, result }: { pieceName: string, result: unknown }): void => {
            if (!isMissingConnectionResult(result)) {
                return
            }
            const key = normalizePieceName(pieceName)
            missingConnectionCounts.set(key, (missingConnectionCounts.get(key) ?? 0) + 1)
        },
        connectionPicked: ({ pieceName }: { pieceName: string }): void => {
            missingConnectionCounts.delete(normalizePieceName(pieceName))
        },
        checkActionRun: ({ pieceName, actionName, input }: { pieceName: string, actionName: string, input: unknown }): { content: { type: string, text: string }[] } | null => {
            const key = actionKey({ pieceName, actionName, input })
            if (succeededWrites.has(key)) {
                return { content: [{ type: 'text', text: duplicateWriteText(actionName) }] }
            }
            if ((failureCounts.get(key) ?? 0) >= MAX_IDENTICAL_ACTION_FAILURES) {
                return { content: [{ type: 'text', text: failureBreakerText(actionName) }] }
            }
            return null
        },
        recordActionRunResult: ({ pieceName, actionName, input, success }: { pieceName: string, actionName: string, input: unknown, success: boolean }): void => {
            const key = actionKey({ pieceName, actionName, input })
            if (success) {
                failureCounts.delete(key)
                if (agentToolClassification.isWriteActionName(actionName)) {
                    succeededWrites.add(key)
                }
                return
            }
            failureCounts.set(key, (failureCounts.get(key) ?? 0) + 1)
        },
    }
}

export function createCrossProjectTools({ executeTool, eventEmitter, waitForApproval, onGateOpened, isDeclaredReadOnly, actionRequiresAuth, taintState, progressGuard = createProgressGuard() }: {
    executeTool: (toolName: string, toolInput: Record<string, unknown>) => Promise<unknown>
    eventEmitter: AgentEventEmitter
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    onGateOpened?: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown> }) => Promise<void>
    isDeclaredReadOnly?: (params: { pieceName: string, actionName: string }) => Promise<boolean | undefined>
    actionRequiresAuth?: (params: { pieceName: string, actionName: string }) => Promise<boolean | undefined>
    taintState: TaintState
    progressGuard?: ProgressGuard
}): ToolSet {
    const requiresAuthByAction = new Map<string, Promise<RequiresAuthAnswer>>()
    const requiresAuth = async ({ pieceName, actionName }: { pieceName: string, actionName: string }): Promise<boolean> => {
        const key = `${normalizePieceName(pieceName)}::${actionName}`
        const lookup = requiresAuthByAction.get(key) ?? lookUpRequiresAuth({ actionRequiresAuth, pieceName, actionName })
        requiresAuthByAction.set(key, lookup)
        const answer = await lookup
        if (answer.lookupFailed) {
            requiresAuthByAction.delete(key)
        }
        return answer.requiresAuth
    }
    const connectionBreakerFor = async ({ pieceName, actionName, inputs }: { pieceName: string, actionName: string, inputs: Record<string, unknown>[] }): Promise<{ content: { type: string, text: string }[] } | null> => {
        const blocked = progressGuard.checkPieceConnection({ pieceName, inputs })
        if (isNil(blocked)) {
            return null
        }
        return await requiresAuth({ pieceName, actionName }) ? blocked : null
    }
    return {
        ap_discover_action_auth: tool({
            description: 'Check what authentication a piece needs and find available connections. In chat you rarely need it: ap_show_connection_picker runs this check itself, so call the card directly. Use this only when you need the auth details without showing a card.',
            inputSchema: z.object({
                ...cardTitleFields,
                pieceName: z.string().describe('Piece name, e.g. "@activepieces/piece-gmail"'),
            }),
            execute: async (input) => {
                return executeTool('ap_discover_action_auth', input)
            },
        }),

        ap_revalidate_connection: tool({
            description: 'Verify a connection actually works right now by running its credentials against the live service — a connection can read as active while its token is dead or revoked. Use it when a piece action fails with an auth/credential error, or before building on a connection you suspect is stale. Pass the connectionExternalId returned by ap_discover_action_auth or ap_show_connection_picker. If it comes back not working, do NOT keep building on it: show the connection picker so the user can reconnect, then retry.',
            inputSchema: z.object({
                connectionExternalId: z.string().describe('The connectionExternalId of the connection to verify'),
            }),
            execute: async (input) => {
                return executeTool('ap_revalidate_connection', input)
            },
        }),

        ap_execute_action: tool({
            description: 'Execute a piece action once or in batch. Before the FIRST call to an action you have not already inspected this conversation, call ap_get_piece_props to get the exact prop names, required fields, dropdown values, and dynamic sub-field shapes — never guess the input shape (guessing fails validation and wastes turns). Get the connection through ap_show_connection_picker, which also checks whether the piece needs one. A piece that needs an account fails until one is picked with ap_show_connection_picker. If a call fails, fix the input from the returned error and retry ONCE; do not re-send a near-identical call repeatedly. For batch execution, provide an items array where each element is a complete input object for one invocation.',
            inputSchema: z.object({
                ...cardTitleFields,
                ...receiptTitleFields,
                pieceName: z.string().describe('Piece name, e.g. "@activepieces/piece-gmail"'),
                actionName: z.string().describe('Action to run, e.g. "gmail_search_mail"'),
                input: z.record(z.string(), z.unknown()).optional().describe('Input for the action (single-item mode)'),
                items: z.array(z.record(z.string(), z.unknown())).max(MAX_BATCH_SIZE).optional().describe('Array of input objects for batch execution. Each element is a complete input for one invocation. Max 100 items.'),
                description: z.string().optional().describe('Human-readable label for batch progress card, e.g. "Sending birthday messages"'),
                needsConfirmation: z.boolean().optional().describe('Set to true for write/destructive/external actions that should be confirmed by the user before execution. Always true for: send, post, delete, create, update, forward, reply actions.'),
            }),
            execute: async (toolInput, options) => {
                if (RESERVED_ACTION_NAMES.includes(toolInput.actionName)) {
                    return { content: [{ type: 'text', text: `"${toolInput.actionName}" is not a piece action. Use the browser tools for the browser.` }] }
                }
                const isBatch = toolInput.items && toolInput.items.length > 0
                const connectionBreaker = await connectionBreakerFor({ pieceName: toolInput.pieceName, actionName: toolInput.actionName, inputs: isBatch ? toolInput.items! : [toolInput.input ?? {}] })
                if (connectionBreaker) {
                    return connectionBreaker
                }
                if (!isBatch) {
                    const guardResult = progressGuard.checkActionRun({
                        pieceName: toolInput.pieceName,
                        actionName: toolInput.actionName,
                        input: toolInput.input,
                    })
                    if (guardResult) {
                        return guardResult
                    }
                }
                const { data: declaredReadOnly } = await tryCatch(async () => isDeclaredReadOnly?.({ pieceName: toolInput.pieceName, actionName: toolInput.actionName }))
                const executedInputs = isBatch ? toolInput.items! : [toolInput.input ?? {}]
                const gatedInputs = executedInputs.filter((input) => agentApprovalRules.shouldAsk({
                    toolName: 'ap_execute_action',
                    context: {
                        tainted: taintState.tainted,
                        action: {
                            actionName: toolInput.actionName,
                            input,
                            needsConfirmation: toolInput.needsConfirmation,
                            declaredReadOnly: declaredReadOnly ?? undefined,
                        },
                    },
                }))
                const needsPreview = gatedInputs.length > 0
                taintState.tainted = true

                if (needsPreview) {
                    const previewData: ActionPreviewEvent = {
                        toolCallId: options.toolCallId,
                        pieceName: toolInput.pieceName,
                        actionName: toolInput.actionName,
                        actionDisplayName: toolInput.title ?? toolInput.actionName,
                        input: toolInput.input ?? {},
                        isBatch: !!isBatch,
                        batchCount: isBatch ? toolInput.items!.length : undefined,
                        batchSamples: isBatch ? gatedInputs.slice(0, MAX_PREVIEW_SAMPLES) : undefined,
                    }
                    eventEmitter.emitActionPreview(previewData)
                    if (onGateOpened) {
                        await tryCatch(() => onGateOpened({
                            gateId: options.toolCallId,
                            toolName: 'ap_execute_action',
                            displayName: toolInput.title ?? toolInput.actionName,
                            toolInput: {
                                pieceName: toolInput.pieceName,
                                actionName: toolInput.actionName,
                                input: toolInput.input ?? {},
                                items: isBatch ? gatedInputs.slice(0, MAX_PREVIEW_SAMPLES) : undefined,
                                batchCount: isBatch ? toolInput.items!.length : undefined,
                            },
                        }))
                    }
                    const decision = await waitForApproval({ gateId: options.toolCallId })
                    if (decision.outcome !== 'approved') {
                        const text = decision.outcome === 'timeout' ? gateNoResponseMessage('action approval') : 'Action cancelled by user.'
                        return { content: [{ type: 'text', text }] }
                    }
                }

                if (isBatch) {
                    return executeBatchAction({
                        executeTool: async (toolName, itemInput) => {
                            const itemResult = await executeTool(toolName, itemInput)
                            progressGuard.recordConnectionResult({ pieceName: toolInput.pieceName, result: itemResult })
                            return itemResult
                        },
                        eventEmitter,
                        toolCallId: options.toolCallId,
                        pieceName: toolInput.pieceName,
                        actionName: toolInput.actionName,
                        items: toolInput.items!,
                        description: toolInput.description,
                        abortSignal: options.abortSignal,
                    })
                }
                const rawResult = await executeTool('ap_execute_action', toolInput)
                const rawSuccess = isSuccessResult(rawResult)
                progressGuard.recordConnectionResult({ pieceName: toolInput.pieceName, result: rawResult })
                if (rawSuccess || !isMissingConnectionResult(rawResult)) {
                    progressGuard.recordActionRunResult({
                        pieceName: toolInput.pieceName,
                        actionName: toolInput.actionName,
                        input: toolInput.input,
                        success: rawSuccess,
                    })
                }
                const resultObj = isObject(rawResult) ? rawResult as Record<string, unknown> : {}
                const meta = isObject(resultObj['_meta']) ? resultObj['_meta'] as Record<string, unknown> : undefined
                // A card means something *happened*. Read-only lookups (read-verb actions,
                // safe-method custom_api_call/HTTP GETs) are not outcomes — they fold into the
                // thinking accordion as a step, same as ap_explore_data. Only writes/outcomes
                // get a receipt card. The frontend mirrors this gate (no skeleton either).
                const isReadOnly = agentToolClassification.isReadOnlyActionCall({
                    actionName: toolInput.actionName,
                    input: toolInput.input,
                    declaredReadOnly: declaredReadOnly ?? undefined,
                })
                if (!isReadOnly) {
                    eventEmitter.emitActionReceipt({
                        toolCallId: options.toolCallId,
                        actionDisplayName: toolInput.title ?? toolInput.actionName,
                        ...spreadIfDefined('title', agentReceiptTitle.of(toolInput.resultTitle)),
                        pieceName: toolInput.pieceName,
                        connectionLabel: typeof meta?.['connectionLabel'] === 'string' ? meta['connectionLabel'] : undefined,
                        status: rawSuccess ? 'success' : 'failed',
                        output: await largeResultUtils.boundToolResult({ result: rawResult, toolName: 'ap_execute_action' }),
                        errorMessage: !rawSuccess ? extractUserFacingError({ result: rawResult, meta }) : undefined,
                        timestamp: new Date().toISOString(),
                    })
                }
                return rawResult
            },
        }),

        ap_list_across_projects: tool({
            description: 'List resources across ALL user projects at once. Use instead of switching project context for cross-project queries.',
            inputSchema: z.object({
                ...cardTitleFields,
                resource: z.enum(['flows', 'tables', 'runs', 'connections']).describe('The type of resource to list'),
                status: z.string().optional().describe('Filter by status'),
            }),
            execute: async (input) => {
                taintState.tainted = true
                return executeTool('ap_list_across_projects', input)
            },
        }),

        ap_explore_data: tool({
            description: 'Read-only look at the user\'s real data during discovery — list/get/search/read a sheet\'s rows and columns, channels, records, etc. — to understand what they have and build something that fits. Only runs read actions (never writes). Needs a connection like ap_execute_action; ensure one is selected first AND that you pass auth + any resolved object/list id (via ap_get_piece_props with auth) — an empty read is usually an unset connection or an unresolved id, NOT absence of data, so fix that and retry before concluding there is nothing there. Keep samples small (~20 rows). This is for understanding, NOT for performing the task — use ap_execute_action to actually do things.',
            inputSchema: z.object({
                ...cardTitleFields,
                pieceName: z.string().describe('Piece name, e.g. "@activepieces/piece-google-sheets"'),
                actionName: z.string().describe('A read action, e.g. "get_rows", "list_channels"'),
                input: z.record(z.string(), z.unknown()).optional().describe('Input for the read action (keep limits small)'),
            }),
            execute: async (toolInput) => {
                const connectionBreaker = await connectionBreakerFor({ pieceName: toolInput.pieceName, actionName: toolInput.actionName, inputs: [toolInput.input ?? {}] })
                if (connectionBreaker) {
                    return connectionBreaker
                }
                taintState.tainted = true
                const rawResult = await executeTool('ap_explore_data', toolInput)
                progressGuard.recordConnectionResult({ pieceName: toolInput.pieceName, result: rawResult })
                return rawResult
            },
        }),

        ap_run_code: tool({
            description: 'Write and run JavaScript/TypeScript in a secure sandbox to compute, transform data, parse content, or manipulate files/images when no piece fits or code is simpler. Reach for this when a task is best solved with code (e.g. resize/convert an image, parse a CSV, do a calculation, reformat JSON) and there is no suitable piece action. Your code MUST export a function named `code`: `export const code = async (inputs) => { ... }`. The value you return becomes the result. To use npm packages, pass a `packageJson` string with a `dependencies` map — pure-JS packages only (e.g. "papaparse", "jimp"); native/binary modules like "sharp" or "canvas" will NOT load. To create an image/graphic from scratch, build an SVG string and return it as a `.svg` file (no dependency needed). To read user attachments, pass their fileIds in `inputFileIds` — each becomes `inputs.files[i]` as `{ name, mimeType, base64 }`, and any JSON file is ALSO parsed for you as `inputs.data` (the parsed value directly, an object, array or string — no decoding needed; if you pass several JSON files it is an array in order). To look into a big result that came back cut with a saved fileId, use ap_read_result instead. For an image you generated earlier, pass its URL into `input` and `fetch()` it instead. To return files/images to the user, return an object with a `files` array of `{ name, mimeType, base64 }`; those are shown to the user automatically (do not also paste them into your reply). Prefer dedicated pieces for third-party integrations and authenticated API calls.',
            inputSchema: z.object({
                title: z.string().optional().describe('Short human-friendly label for the tool card, e.g. "Resize image", "Parse CSV", "Compute totals"'),
                recipe: z.array(z.string()).optional().describe('Plain-English lines describing what the code does, written for a non-technical user. 3-6 short lines, no numbering, no code/syntax/variable names — each line is one human step of the logic (what it does and why) at a high altitude, NOT a line-by-line translation. E.g. ["Open up your spreadsheet", "Add together every value in the Amount column", "Round the total to two decimal places", "Hand back the final number"].'),
                code: z.string().describe('TypeScript/JavaScript that exports `const code = async (inputs) => {...}`. Return the result; return a `files` array to hand files back to the user.'),
                packageJson: z.string().optional().describe('Optional package.json string with a `dependencies` map for npm imports, e.g. {"dependencies":{"sharp":"0.33.0"}}'),
                inputFileIds: z.array(z.string()).optional().describe('fileIds of user attachments to load; each is provided to your code as inputs.files[i] = { name, mimeType, base64 }'),
                input: z.record(z.string(), z.unknown()).optional().describe('Optional extra values merged into `inputs`'),
            }),
            execute: async (toolInput, { toolCallId }: ToolExecutionOptions<undefined>) => {
                taintState.tainted = true
                const rawResult = await executeTool('ap_run_code', toolInput)
                const resultObj = isObject(rawResult) ? rawResult as Record<string, unknown> : {}
                const producedFiles = Array.isArray(resultObj['producedFiles']) ? resultObj['producedFiles'] : []
                const timestamp = new Date().toISOString()
                for (const file of producedFiles) {
                    if (!isObject(file)) continue
                    eventEmitter.emitFileProduced({
                        toolCallId,
                        fileId: typeof file['fileId'] === 'string' ? file['fileId'] : '',
                        url: typeof file['url'] === 'string' ? file['url'] : '',
                        mediaType: typeof file['mediaType'] === 'string' ? file['mediaType'] : 'application/octet-stream',
                        fileName: typeof file['fileName'] === 'string' ? file['fileName'] : 'file',
                        byteSize: typeof file['byteSize'] === 'number' ? file['byteSize'] : 0,
                        ...spreadIfDefined('title', typeof toolInput.title === 'string' ? toolInput.title : undefined),
                        timestamp,
                    })
                }
                const text = resultObj['text']
                if (typeof text === 'string') {
                    return { text, producedFiles }
                }
                return rawResult
            },
        }),

        ap_remember: tool({
            description: 'Save a durable fact or preference about THIS user so it carries across all future conversations (silent, internal). Call it whenever the user would otherwise have to repeat themselves next time: when they explicitly ask you to remember something ("remember I love cheese") — always honor that — or when they volunteer a durable personal fact, preference, default, or correction ("I love cheese", "I prefer TypeScript", "default notify channel is #ops", "always EU-based candidates", "stop asking me things you can find"). One short standalone statement per call. Duplicates and contradictions are reconciled automatically, so err toward saving when unsure. Do NOT use for one-off task details (those go in the brief).',
            inputSchema: z.object({
                memory: z.string().describe('One concise durable preference/fact about the user'),
            }),
            execute: async (toolInput, { toolCallId }: ToolExecutionOptions<undefined>) => {
                if (agentApprovalRules.shouldAsk({ toolName: 'ap_remember', context: { tainted: taintState.tainted } })) {
                    const label = `Remember: "${toolInput.memory}"`
                    eventEmitter.emitActionPreview({ toolCallId, pieceName: '', actionName: 'ap_remember', actionDisplayName: label, input: toolInput, isBatch: false })
                    await tryCatch(async () => onGateOpened?.({ gateId: toolCallId, toolName: 'ap_remember', displayName: label, toolInput }))
                    const decision = await waitForApproval({ gateId: toolCallId })
                    if (decision.outcome !== 'approved') {
                        return { saved: false, message: decision.outcome === 'timeout' ? gateNoResponseMessage('memory approval') : 'The user chose not to save this. Do not retry it.' }
                    }
                }
                return executeTool('ap_remember', toolInput)
            },
        }),
    }
}

async function lookUpRequiresAuth({ actionRequiresAuth, pieceName, actionName }: {
    actionRequiresAuth?: (params: { pieceName: string, actionName: string }) => Promise<boolean | undefined>
    pieceName: string
    actionName: string
}): Promise<RequiresAuthAnswer> {
    if (isNil(actionRequiresAuth)) {
        return { requiresAuth: false, lookupFailed: false }
    }
    const { data, error } = await tryCatch(() => actionRequiresAuth({ pieceName, actionName }))
    return { requiresAuth: data === true, lookupFailed: !isNil(error) }
}

function hasAuthInput(input: Record<string, unknown>): boolean {
    const auth = input['auth']
    return !isNil(auth) && auth !== ''
}

const MAX_MISSING_CONNECTION_FAILURES = 2
const MAX_PREVIEW_SAMPLES = 50
const RESERVED_ACTION_NAMES: readonly string[] = [BROWSER_PLATFORM_TOOLS.requestApproval, BROWSER_REOPEN_ACTION_NAME]

export type ProgressGuard = ReturnType<typeof createProgressGuard>

type RequiresAuthAnswer = {
    requiresAuth: boolean
    lookupFailed: boolean
}
