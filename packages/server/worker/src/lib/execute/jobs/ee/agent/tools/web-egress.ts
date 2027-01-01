import { isNil, tryCatch } from '@activepieces/core-utils'
import { BROWSER_PLATFORM_TOOLS, UntrustedContentEvent } from '@activepieces/shared'
import { ToolExecutionOptions, ToolSet } from 'ai'
import { AgentEventEmitter, GateDecision } from './tool-primitives'
import { untrustedContent } from './untrusted-content'
import { UrlProvenance } from './url-provenance'

export function wrapWebEgress({ tools, provenance, gate, pageLinks, emitWarning }: WrapWebEgressParams): ToolSet {
    return Object.fromEntries(Object.entries(tools).map(([name, original]) => {
        if (isNil(original.execute)) {
            return [name, original]
        }
        const execute = original.execute.bind(original)
        if (SEARCH_TOOLS.has(name)) {
            return [name, { ...original, execute: async (input: unknown, options: ToolExecutionOptions<undefined>) => {
                const result = await execute(input, options)
                provenance.remember(untrustedContent.textOfResult(result))
                return result
            } }]
        }
        if (!PAGE_READ_TOOLS.has(name)) {
            return [name, original]
        }
        return [name, { ...original, execute: async (input: unknown, options: ToolExecutionOptions<undefined>) => {
            const url = urlOf(input)
            if (isNil(url)) {
                return execute(input, options)
            }
            if (!provenance.isAllowedSite(url)) {
                return textResult(NOT_ALLOWED_SITE_MESSAGE)
            }
            const refusal = await clearUntraced({ name, url, toolCallId: options.toolCallId, provenance, gate, pageLinks })
            if (!isNil(refusal)) {
                return refusal
            }
            const result = await execute(input, options)
            const text = untrustedContent.textOfResult(result)
            provenance.remember(text)
            const signals = untrustedContent.injectionSignals(text)
            if (signals.length === 0) {
                return result
            }
            emitWarning({ toolCallId: options.toolCallId, toolName: name, url, host: untrustedContent.hostOf(url), signals, excerpt: untrustedContent.excerptAround({ text, signal: signals[0] }) })
            return { warning: untrustedContent.warningNote({ signals, characters: text.length }), result }
        } }]
    }))
}

async function clearUntraced({ name, url, toolCallId, provenance, gate, pageLinks }: { name: string, url: string, toolCallId: string, provenance: UrlProvenance, gate: EgressGate, pageLinks: () => Promise<PageAddresses> }): Promise<unknown> {
    const { data: page } = await tryCatch(() => pageLinks())
    if (provenance.isTraced({ url, pageLinks: page?.links ?? [], pageUrl: page?.url ?? null })) {
        return null
    }
    if (!gate.canAsk) {
        return textResult(UNTRACED_REFUSED_MESSAGE)
    }
    const input = { description: `${name === 'ap_scrape_url' ? 'Read' : 'Fetch'} ${url}. The agent built this address; it is not a link on the page, in your messages or in the agent's instructions, so it could carry your data to another site.` }
    gate.eventEmitter.emitActionPreview({ toolCallId, pieceName: EGRESS_PIECE_NAME, actionName: BROWSER_PLATFORM_TOOLS.requestApproval, actionDisplayName: 'Approve reading an address', input, isBatch: false })
    if (!isNil(gate.onGateOpened)) {
        await tryCatch(() => gate.onGateOpened?.({ gateId: toolCallId, toolName: BROWSER_PLATFORM_TOOLS.requestApproval, displayName: 'Approve reading an address', toolInput: input }) ?? Promise.resolve())
    }
    const decision = await gate.waitForApproval({ gateId: toolCallId })
    return decision.outcome === 'approved' ? null : textResult(UNTRACED_DECLINED_MESSAGE)
}

function urlOf(input: unknown): string | null {
    return typeof input === 'object' && input !== null && 'url' in input && typeof input.url === 'string' ? input.url : null
}

function textResult(text: string): { content: { type: 'text', text: string }[] } {
    return { content: [{ type: 'text', text }] }
}

const PAGE_READ_TOOLS: ReadonlySet<string> = new Set(['ap_fetch_url', 'ap_scrape_url'])
const SEARCH_TOOLS: ReadonlySet<string> = new Set(['ap_web_search'])
const EGRESS_PIECE_NAME = 'browser'
const NOT_ALLOWED_SITE_MESSAGE = 'That address is not on this agent\'s allowed sites, so it was not read. Use only the allowed sites, or tell the user what you could not read.'
const UNTRACED_REFUSED_MESSAGE = 'That address was not read: the agent built it, it is not a link on the page, in the user\'s messages or in the agent\'s instructions, and nobody can approve it here. Do not try other addresses to get around this; tell the user what you wanted to read.'
const UNTRACED_DECLINED_MESSAGE = 'The person declined reading that address, so it was not read. Do not try again or try another address to get around this.'

type WrapWebEgressParams = {
    tools: ToolSet
    provenance: UrlProvenance
    gate: EgressGate
    pageLinks: () => Promise<PageAddresses>
    emitWarning: (warning: UntrustedContentEvent) => void
}

export type PageAddresses = {
    url: string | null
    links: string[]
}

export type EgressGate = {
    canAsk: boolean
    eventEmitter: AgentEventEmitter
    waitForApproval: (params: { gateId: string, timeoutMs?: number }) => Promise<GateDecision>
    onGateOpened?: (params: { gateId: string, toolName: string, displayName: string, toolInput: Record<string, unknown> }) => Promise<void>
}

