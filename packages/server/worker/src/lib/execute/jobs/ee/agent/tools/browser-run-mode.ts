import { isNil } from '@activepieces/core-utils'
import { AgentRunSource, agentToolSkills, BROWSER_PLATFORM_TOOLS } from '@activepieces/shared'

function modeOf({ source, browser, denied, attended, dryRun, discoveryOnly }: { source: AgentRunSource, browser: boolean, denied: boolean, attended: boolean, dryRun: boolean, discoveryOnly: boolean }): BrowserRunMode | null {
    if (dryRun || discoveryOnly || denied) {
        return null
    }
    if (source === AgentRunSource.CHAT || (source === AgentRunSource.AGENT && browser)) {
        return BrowserRunMode.CHAT
    }
    if (source === AgentRunSource.FLOW_STEP && browser) {
        return attended ? BrowserRunMode.WATCHED_FLOW_STEP : BrowserRunMode.UNWATCHED_FLOW_STEP
    }
    return null
}

function waitsForUser(mode: BrowserRunMode): boolean {
    return mode === BrowserRunMode.WATCHED_FLOW_STEP
}

function stopOnRequestUser({ steps }: { steps: readonly { toolCalls: readonly { toolName: string, input: unknown }[] }[] }): boolean {
    const lastStep = steps.at(-1)
    if (isNil(lastStep)) {
        return false
    }
    return lastStep.toolCalls.some((call) => stopsTurnOnRequestUser(agentToolSkills.effectiveToolCall({ toolName: call.toolName, input: call.input }).toolName))
}

function stopsTurnOnRequestUser(toolName: string): boolean {
    return toolName === BROWSER_PLATFORM_TOOLS.requestUser
}

export enum BrowserRunMode {
    CHAT = 'chat',
    WATCHED_FLOW_STEP = 'watched_flow_step',
    UNWATCHED_FLOW_STEP = 'unwatched_flow_step',
}

export const browserRunMode = {
    modeOf,
    waitsForUser,
    stopOnRequestUser,
    stopsTurnOnRequestUser,
}
