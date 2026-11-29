import { isNil, isObject, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { AppConnectionStatus, pickDefaultConnectionExternalId } from '@activepieces/shared'
import { tool, ToolExecutionOptions, ToolSet } from 'ai'
import { z } from 'zod'
import { GateDecision, gateNoResponseMessage, normalizePieceName, questionTextSchema, questionTitleSchema, richOptionSchema, stableStringify } from './tool-primitives'

export function createDisplayTools({ waitForApproval, displayToolTimeoutMs, onConnectionSelected, onConnectorReconnected, onGateOpened, accountAlreadyChosenFor, connectionChosenEarlierFor, pieceNeedsNoConnection, autoPickedConnectionFor }: {
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    displayToolTimeoutMs: number
    onConnectionSelected?: (params: { pieceName: string, connectionExternalId: string, label: string, projectId: string }) => Promise<void>
    onConnectorReconnected?: (connectorUuid: string) => void
    onGateOpened?: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown> }) => Promise<void>
    accountAlreadyChosenFor?: (pieceName: string) => boolean
    connectionChosenEarlierFor?: (pieceName: string) => Promise<{ externalId: string, label: string } | null>
    pieceNeedsNoConnection?: (pieceName: string) => Promise<boolean>
    autoPickedConnectionFor?: (pieceName: string) => Promise<PickedConnection | null>
}): ToolSet {
    const unansweredCards = new Set<string>()

    async function storeApprovedConnection({ input, payload }: { input: Record<string, unknown>, payload: Record<string, unknown> }): Promise<{ connectionExternalId?: string, label?: string }> {
        const pieceName = normalizePieceName(typeof input['piece'] === 'string' ? input['piece'] : '')
        const cardChoseAccount = typeof payload['connectionExternalId'] === 'string'
        const autoPicked = cardChoseAccount || isNil(autoPickedConnectionFor) ? null : await autoPickedConnectionFor(pieceName)
        const chosen = isNil(autoPicked) ? payload : { connectionExternalId: autoPicked.externalId, label: autoPicked.label, projectId: autoPicked.projectId }
        const connectionExternalId = typeof chosen['connectionExternalId'] === 'string' ? chosen['connectionExternalId'] : undefined
        const label = typeof chosen['label'] === 'string' ? chosen['label'] : undefined
        const projectId = typeof chosen['projectId'] === 'string' ? chosen['projectId'] : ''
        if (!isNil(connectionExternalId) && onConnectionSelected) {
            await onConnectionSelected({ pieceName, connectionExternalId, label: label ?? connectionExternalId, projectId })
        }
        return { ...spreadIfDefined('connectionExternalId', connectionExternalId), ...spreadIfDefined('label', label) }
    }

    function refuseIfAccountAlreadyChosen(input: Record<string, unknown>): { content: { type: string, text: string }[] } | undefined {
        const piece = typeof input['piece'] === 'string' ? input['piece'] : ''
        if (isNil(accountAlreadyChosenFor) || !accountAlreadyChosenFor(normalizePieceName(piece))) {
            return undefined
        }
        const displayName = typeof input['displayName'] === 'string' ? input['displayName'] : piece
        return { content: [{ type: 'text', text: `This agent already runs on the ${displayName} account its author chose, so there is nothing to connect or reconnect here and this card was not shown. Use the ${displayName} tool. If it fails, say exactly what failed — do not describe it as a connection problem unless the failure says the credentials were rejected.` }] }
    }

    async function refuseIfPickedEarlierInConversation(input: Record<string, unknown>): Promise<{ content: { type: string, text: string }[] } | undefined> {
        if (input['switchAccount'] === true) {
            return undefined
        }
        const piece = typeof input['piece'] === 'string' ? input['piece'] : ''
        const chosenEarlier = isNil(connectionChosenEarlierFor) ? null : await connectionChosenEarlierFor(normalizePieceName(piece))
        if (isNil(chosenEarlier)) {
            return undefined
        }
        const displayName = typeof input['displayName'] === 'string' ? input['displayName'] : piece
        return { content: [{ type: 'text', text: `The user already picked the ${displayName} account "${chosenEarlier.label}" earlier in this conversation, so the card was not shown again. Use connectionExternalId "${chosenEarlier.externalId}" and carry on without asking. If they ask to use a different account, call this again with switchAccount true.` }] }
    }

    async function refuseIfNoConnectionNeeded(input: Record<string, unknown>): Promise<CardRefusal | undefined> {
        if (isNil(pieceNeedsNoConnection)) {
            return undefined
        }
        const piece = typeof input['piece'] === 'string' ? input['piece'] : ''
        const displayName = typeof input['displayName'] === 'string' ? input['displayName'] : piece
        const { data: needsNoConnection, error } = await tryCatch(() => pieceNeedsNoConnection(normalizePieceName(piece)))
        if (!isNil(error)) {
            return { notShown: true, content: [{ type: 'text', text: `Could not check whether ${displayName} needs a connection, so the card was not shown. Call this again.` }] }
        }
        if (!needsNoConnection) {
            return undefined
        }
        return { notShown: true, content: [{ type: 'text', text: `${displayName} needs no connection, so the card was not shown. Call its actions without auth.` }] }
    }

    function blockingExecute({ dismissMessage, successKey, toolName, getDisplayName, onApproved, refuseWhen }: {
        dismissMessage: string | ((input: Record<string, unknown>) => string)
        successKey?: string
        toolName: string
        getDisplayName?: (input: Record<string, unknown>) => string
        onApproved?: (params: { input: Record<string, unknown>, payload?: Record<string, unknown> }) => Promise<Record<string, unknown>>
        refuseWhen?: (input: Record<string, unknown>) => CardRefusal | undefined | Promise<CardRefusal | undefined>
    }) {
        return async (input: Record<string, unknown>, options: ToolExecutionOptions<undefined>) => {
            const refusal = await refuseWhen?.(input)
            if (!isNil(refusal)) {
                return refusal
            }
            const displayName = getDisplayName?.(input) ?? toolName
            const cardKey = cardIdentity({ toolName, input })
            if (unansweredCards.has(cardKey)) {
                return { notShown: true, message: cardStillUnansweredMessage(displayName) }
            }
            if (onGateOpened) {
                const fallbackName = typeof input['displayName'] === 'string' ? input['displayName'] : toolName
                await tryCatch(() => onGateOpened({
                    gateId: options.toolCallId,
                    toolName,
                    displayName: getDisplayName?.(input) ?? fallbackName,
                    toolInput: input,
                }))
            }
            const decision = await waitForApproval({ gateId: options.toolCallId, timeoutMs: displayToolTimeoutMs })
            if (decision.outcome === 'timeout') {
                unansweredCards.add(cardKey)
                return { timedOut: true, message: gateNoResponseMessage(displayName) }
            }
            if (decision.outcome !== 'approved') {
                return { dismissed: true, message: typeof dismissMessage === 'function' ? dismissMessage(input) : dismissMessage }
            }
            if (onApproved) {
                return onApproved({ input, payload: decision.payload })
            }
            return { [successKey ?? 'approved']: true, ...decision.payload }
        }
    }

    return {
        ap_show_connection_required: tool({
            description: 'Display the connection card for a piece that needs auth. The card lists every account the user has for this piece, pre-selects one, and offers to connect a new account — so this works whether the user has zero, one, or many. After they pick or connect, briefly confirm before proceeding. If they dismiss, respect it — do not proceed without a connection. Prefer ap_show_connection_picker; this is an alias kept for compatibility.',
            inputSchema: z.object({
                piece: z.string().min(1).describe('Piece short name (e.g. "gmail", "slack")'),
                displayName: z.string().describe('Human-readable name (e.g. "Gmail", "Slack")'),
                status: z.enum(['missing', 'error']).optional().describe('Set to "error" when an existing connection needs reconnecting'),
            }),
            execute: blockingExecute({
                toolName: 'ap_show_connection_required',
                refuseWhen: refuseIfAccountAlreadyChosen,
                dismissMessage: 'The user chose not to connect this service. Stop and ask: "Would you like me to continue building with a placeholder you can connect later, or would you prefer to stop here?"',
                onApproved: async ({ input, payload = {} }) => {
                    const { label } = await storeApprovedConnection({ input, payload })
                    return { connected: true, label: label ?? 'Connected' }
                },
            }),
        }),

        ap_show_mcp_reconnect: tool({
            description: 'Display a card prompting the user to reconnect an MCP integration (e.g. Attio) whose authentication has failed or expired. Use ONLY after an mcp__ tool call reported an auth/connection failure. Look up the connector\'s displayName, connectUrl, and logoUrl from list_connectors or search_mcp_registry by matching the connectorUuid. After the user reconnects, briefly confirm and retry the original call once. If the user dismisses, respect it — do not retry; ask whether to continue without it or stop.',
            inputSchema: z.object({
                connectorUuid: z.string().describe('Registry connector id parsed from the failed tool name mcp__<connectorUuid>__action'),
                displayName: z.string().describe('Human-readable connector name, e.g. "Attio"'),
                connectUrl: z.string().describe('Absolute https URL the user opens to (re)authorize this connector, from the registry connector metadata'),
                logoUrl: z.string().optional().describe('Connector logo URL from the registry metadata, if available'),
                reason: z.enum(['expired', 'unauthorized', 'revoked']).optional().describe('Why reconnection is needed'),
            }),
            execute: blockingExecute({
                toolName: 'ap_show_mcp_reconnect',
                getDisplayName: (input) => typeof input['displayName'] === 'string' ? input['displayName'] : 'integration',
                dismissMessage: (input) => `The user chose not to reconnect ${typeof input['displayName'] === 'string' ? input['displayName'] : 'this integration'}. Do not retry the action that failed. Ask whether to continue without it or stop here.`,
                onApproved: async ({ input }) => {
                    const connectorUuid = input['connectorUuid']
                    if (typeof connectorUuid === 'string' && onConnectorReconnected) {
                        onConnectorReconnected(connectorUuid)
                    }
                    return { reconnected: true }
                },
            }),
        }),

        ap_show_connection_picker: tool({
            description: 'The connection card for a piece. Call it directly, with no separate auth check first: it checks the piece itself and answers "needs no connection" for pieces without auth, reuses an account already picked in this conversation, and otherwise shows the card. The card lists every account the user has for that piece, pre-selects one, and offers to connect a new account, so it covers zero, one, or many existing connections. One card per app: when the work needs several apps, call this once for EACH of them in the SAME step (parallel calls, after you know every app the work uses), never one app now and the next one later. Just provide the piece name; the system manages connection details. It returns the chosen connection\'s `connectionExternalId` — pass that exact value as `auth` to ap_get_piece_props / ap_resolve_property_chain / ap_execute_action (never guess or use the label). After the user picks or connects, briefly confirm the account chosen. If they dismiss without selecting, do not pick a connection on their behalf.',
            inputSchema: z.object({
                piece: z.string().min(1).describe('Piece short name'),
                displayName: z.string().describe('Human-readable piece name'),
                switchAccount: z.boolean().optional().describe('Set when the user asked to use a different account, so the card is shown again instead of reusing the one they already picked'),
            }),
            execute: blockingExecute({
                toolName: 'ap_show_connection_picker',
                refuseWhen: async (input) => refuseIfAccountAlreadyChosen(input) ?? await refuseIfPickedEarlierInConversation(input) ?? await refuseIfNoConnectionNeeded(input),
                dismissMessage: (input) => `The user chose not to select a ${typeof input['displayName'] === 'string' ? input['displayName'] : 'service'} account. Do not pick one on their behalf. Ask: "Would you like me to continue building with a placeholder you can connect later, or would you prefer to stop here?"`,
                onApproved: async ({ input, payload = {} }) => {
                    const { connectionExternalId, label } = await storeApprovedConnection({ input, payload })
                    return {
                        selected: true,
                        label: label ?? 'Connected',
                        ...spreadIfDefined('connectionExternalId', connectionExternalId),
                    }
                },
            }),
        }),

        ap_show_project_picker: tool({
            description: 'Display a card for the user to select a project to work in. After selection, briefly confirm which project the user chose before proceeding.',
            inputSchema: z.object({
                question: z.string().optional().describe('Question to show as the card title, e.g. "Which project should I build this in?"'),
                suggestedProjects: z.array(z.object({
                    name: z.string().describe('Project display name'),
                    id: z.string().describe('Project ID'),
                })).min(1),
            }),
            execute: blockingExecute({ dismissMessage: 'The user chose not to select a project. Ask which project they would like to work in, or if they need help deciding.', successKey: 'selected', toolName: 'ap_show_project_picker' }),
        }),

        ap_show_questions: tool({
            description: 'Display a rich card to settle genuine make-or-break choices you cannot infer from context. Use RARELY (at most a couple of questions) — assume sensible defaults instead of interrogating. This card is the ONLY way to ask the user anything — never ask a question in prose. If a need feels open-ended, reframe it into the closest structured type here (a choice/multi_choice of the realistic options, a date/time, a slider) rather than asking free text. Pick the input "type" that makes answering effortless: choice (one of a few — add an icon per option only for 1-2 word labels), multi_choice (several of a few), date (a calendar day), date_range (a span), time (a clock time, e.g. for schedules), slider (a number in a bounded range like thresholds/counts — set min/max), color (a brand/label color). After the user answers, briefly acknowledge before proceeding.',
            inputSchema: z.object({
                // A plain union, not a discriminated one, so a question that leaves out "type" but has options
                // still parses as a single choice. Models often skip "type" for the common case, and the strict
                // discriminator rejected the whole card.
                questions: z.array(z.union([
                    z.object({
                        type: z.literal('choice').default('choice'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                        options: z.array(richOptionSchema).min(2).describe('The choices to pick from (at least two)'),
                        allowCustom: z.boolean().optional().describe('Allow a free-text "other" answer (default true)'),
                    }),
                    z.object({
                        type: z.literal('multi_choice'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                        options: z.array(richOptionSchema).min(2).describe('The choices the user can pick several of'),
                    }),
                    z.object({
                        type: z.literal('date'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                    }),
                    z.object({
                        type: z.literal('date_range'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                    }),
                    z.object({
                        type: z.literal('time'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                    }),
                    z.object({
                        type: z.literal('slider'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                        min: z.number().describe('Minimum value'),
                        max: z.number().describe('Maximum value'),
                        step: z.number().optional().describe('Step increment (default 1)'),
                        unit: z.string().optional().describe('Short unit suffix shown next to the value, e.g. "%", "min", "items"'),
                        defaultValue: z.number().optional().describe('Initial value (defaults to the midpoint)'),
                    }),
                    z.object({
                        type: z.literal('color'),
                        title: questionTitleSchema,
                        question: questionTextSchema,
                        presets: z.array(z.string()).optional().describe('Optional hex color swatches to suggest, e.g. ["#8142E3", "#22C55E"]'),
                    }),
                ])).min(1),
            }),
            execute: blockingExecute({ dismissMessage: 'The user skipped these questions. Proceed with reasonable defaults where possible, and let the user know what assumptions you made.', successKey: 'answered', toolName: 'ap_show_questions' }),
        }),

        ap_show_showcase: tool({
            description: 'Render a designed "showcase" card to introduce yourself or show what is possible — your way to answer "what can you do?", "what is this?", "who are you?" and similar, or to spotlight what the user can do with their connected apps. Use this card, NOT prose and NOT a bullet list. Make it personal and use-case-led: pull the user\'s role and company from the "Who you\'re talking to" note when it is there. CRITICAL — the tile `title` is BOTH what the user reads AND the exact message sent to chat verbatim when they tap it, so write each title as the plain first-person instruction the user themselves would type, and when it runs on specific app(s), NAME them in it so the sent message keeps its context ("Track my competitors in AI", "Enrich HubSpot leads with Apollo", "Summarize my Gmail every morning") — 3-6 words, no marketing words ("supercharge", "unlock", "seamless", "effortless", "10x", "boost", "streamline"), no agent-voice ("I\'ll…", "Wake up to…"), no Title-Case headlines. The `description` is a short sub-line explaining the value (shown under the title, NEVER sent). 3-4 tiles, not a long list. EVERY tile MUST carry a visual — either an `app` (shows its logo) or an `icon` (a kebab-case Lucide name); `app` wins if both are set, and a tile with NEITHER renders broken, so never omit both. The tiles are themselves the clickable options, so do NOT also call ap_show_quick_replies in the same turn. Never hardcode an integration count — say "hundreds".',
            inputSchema: z.object({
                layout: z.enum(['grid', 'list']).optional().describe('Presentation. Defaults to "list" = full-width rows stacked vertically, one use case per line with larger type (the right choice for onboarding and almost always). "grid" = compact 2-up tiles, only for a dense many-app spotlight. Leave unset for the default list.'),
                headline: z.string().optional().describe('OMIT in the default "list" layout — your one warm chat sentence right above the card is the introduction, and a headline inside the card just repeats it. Only for the compact "grid" layout give a short personal headline.'),
                subhead: z.string().optional().describe('Optional one-line subhead under the headline — grid layout only, omit for list'),
                tiles: z.array(z.object({
                    title: z.string().describe('The EXACT message sent to chat verbatim when this tile is tapped — write it as the plain first-person instruction the user would type, 3-6 words, e.g. "Track my competitors in AI". Not a marketing sentence, not agent-voice. When the use case runs on specific app(s), NAME them in the title so the sent message carries its own context.'),
                    description: z.string().describe('ONE short sub-line explaining the value (shown under the title, NEVER sent to chat) — aim for under 110 characters so it fits on a single line; anything longer gets visually cut off'),
                    app: z.string().optional().describe('An app/integration name to show its real logo, e.g. "gmail", "hubspot", "@activepieces/piece-slack". Use for tiles about one of their connected apps. Omit for a generic capability tile.'),
                    icon: z.string().optional().describe('kebab-case Lucide icon name for a generic capability tile. Prefer modern, evocative glyphs: "radar", "target", "orbit", "telescope", "workflow", "waypoints", "brain-circuit", "gauge", "scan-search", "chart-spline", "wand-sparkles", "compass", "timer", "goal", "notebook-pen", "presentation", "wallet", "rocket", "zap", "sparkles", "bot". Ignored when `app` is set.'),
                })).describe('2-4 use-case tiles, personalised to this user (the UI renders at most 4)'),
            }),
            execute: async () => {
                return { displayed: true }
            },
        }),
        ap_show_quick_replies: tool({
            description: 'Offer 1-3 short, relevant follow-up suggestions above the chat input. Only use when concrete next steps genuinely exist; skip it otherwise.',
            inputSchema: z.object({
                replies: z.array(z.string().max(80)).min(1).max(3).describe('Short suggestion texts. Keep to at most 2 when offerRecurringAutomation is true.'),
                offerRecurringAutomation: z.boolean().optional().describe('Set to true when you have just successfully completed a one-time task that could plausibly run on a schedule. When true, the client pins a "Run this automatically every day" suggestion as the last chip, so phrase your replies around OTHER next steps and do not restate that phrase yourself. Omit or leave false for informational answers, partial or failed tasks, and tasks that are already recurring.'),
            }),
            execute: async () => {
                return { displayed: true }
            },
        }),
    }
}

function cardIdentity({ toolName, input }: { toolName: string, input: Record<string, unknown> }): string {
    const piece = input['piece']
    const subject = typeof piece === 'string' ? normalizePieceName(piece) : input['connectorUuid'] ?? input['questions'] ?? null
    return `${toolName}:${stableStringify(subject)}`
}

function cardStillUnansweredMessage(displayName: string): string {
    return `The ${displayName} card was already shown in this turn and the user has not answered it, so it was not shown again. Do not ask for it again now. End your reply with one short line saying what you need from them, and continue when they answer.`
}

function preselectedConnection({ stored }: { stored: unknown }): PickedConnection | null {
    if (!Array.isArray(stored)) {
        return null
    }
    const healthy = stored.filter((connection): connection is PickedConnection & { updated?: string } => isObject(connection)
        && connection['status'] === AppConnectionStatus.ACTIVE
        && typeof connection['externalId'] === 'string'
        && typeof connection['label'] === 'string'
        && typeof connection['projectId'] === 'string')
    const externalId = pickDefaultConnectionExternalId({
        healthy,
        updatedByExternalId: Object.fromEntries(healthy.map((connection) => [connection.externalId, connection.updated])),
    })
    const picked = healthy.find((connection) => connection.externalId === externalId)
    return isNil(picked) ? null : { externalId: picked.externalId, label: picked.label, projectId: picked.projectId }
}

export const displayToolUtils = { preselectedConnection }

type CardRefusal = { content: { type: string, text: string }[], notShown?: true }

export type PickedConnection = { externalId: string, label: string, projectId: string }
