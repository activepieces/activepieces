import { AgentRunSource, BROWSER_PLATFORM_TOOLS } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { browserRunMode, BrowserRunMode } from '../../../../../../src/lib/execute/jobs/ee/agent/tools/browser-run-mode'

describe('which browser mode a run gets', () => {
    const base = { source: AgentRunSource.CHAT, browser: false, denied: false, attended: false, dryRun: false, discoveryOnly: false }

    it('gives no browser to a run started by a token that may not use it', () => {
        expect(browserRunMode.modeOf({ ...base, denied: true })).toBeNull()
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.AGENT, browser: true, denied: true })).toBeNull()
    })

    it('gives no browser to a dry run or a discovery-only run', () => {
        expect(browserRunMode.modeOf({ ...base, dryRun: true })).toBeNull()
        expect(browserRunMode.modeOf({ ...base, discoveryOnly: true })).toBeNull()
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.FLOW_STEP, browser: true, attended: true, dryRun: true })).toBeNull()
    })

    it('gives chat the chat browser', () => {
        expect(browserRunMode.modeOf(base)).toBe(BrowserRunMode.CHAT)
    })

    it('gives no browser to a flow step that did not opt in', () => {
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.FLOW_STEP, attended: true })).toBeNull()
    })

    it('gives an opted-in flow step a watched or unwatched browser by whether someone is watching', () => {
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.FLOW_STEP, browser: true, attended: true })).toBe(BrowserRunMode.WATCHED_FLOW_STEP)
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.FLOW_STEP, browser: true, attended: false })).toBe(BrowserRunMode.UNWATCHED_FLOW_STEP)
    })

    it('waits for the person inside the turn only for a watched flow step', () => {
        expect(browserRunMode.waitsForUser(BrowserRunMode.WATCHED_FLOW_STEP)).toBe(true)
        expect(browserRunMode.waitsForUser(BrowserRunMode.CHAT)).toBe(false)
        expect(browserRunMode.waitsForUser(BrowserRunMode.UNWATCHED_FLOW_STEP)).toBe(false)
    })

    it('gives a saved agent the chat browser only when the agent turned the browser on', () => {
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.AGENT, browser: true })).toBe(BrowserRunMode.CHAT)
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.AGENT, browser: false })).toBeNull()
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.AGENT, browser: true, dryRun: true })).toBeNull()
    })

    it('gives no browser to other sources', () => {
        expect(browserRunMode.modeOf({ ...base, source: AgentRunSource.AGENT_BUILDER, browser: true })).toBeNull()
    })
})

describe('stopping the chat turn on a take-over request', () => {
    it('stops when the last step asks the user to take over directly', () => {
        expect(browserRunMode.stopOnRequestUser({ steps: [stepCalling({ toolName: BROWSER_PLATFORM_TOOLS.requestUser, input: { reason: 'Log in' } })] })).toBe(true)
    })

    it('stops when the take-over request is wrapped in ap_lazy_tool', () => {
        expect(browserRunMode.stopOnRequestUser({ steps: [stepCalling({ toolName: 'ap_lazy_tool', input: { tool: BROWSER_PLATFORM_TOOLS.requestUser, input: { reason: 'Log in' } } })] })).toBe(true)
    })

    it('does not stop on other browser tools, wrapped or not', () => {
        expect(browserRunMode.stopOnRequestUser({ steps: [stepCalling({ toolName: 'browser_click', input: { target: 'e1' } })] })).toBe(false)
        expect(browserRunMode.stopOnRequestUser({ steps: [stepCalling({ toolName: 'ap_lazy_tool', input: { tool: 'browser_click', input: { target: 'e1' } } })] })).toBe(false)
    })

    it('looks only at the last step', () => {
        expect(browserRunMode.stopOnRequestUser({ steps: [stepCalling({ toolName: BROWSER_PLATFORM_TOOLS.requestUser, input: {} }), stepCalling({ toolName: 'browser_click', input: {} })] })).toBe(false)
        expect(browserRunMode.stopOnRequestUser({ steps: [] })).toBe(false)
    })
})

function stepCalling({ toolName, input }: { toolName: string, input: unknown }): { toolCalls: { toolName: string, input: unknown }[] } {
    return { toolCalls: [{ toolName, input }] }
}
