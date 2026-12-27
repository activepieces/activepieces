import { createConfiguredFlowTools, createConfiguredKnowledgeBaseTools, createConfiguredPieceTools } from './tools/configured-tools'
import { createCrossProjectTools, createProgressGuard } from './tools/cross-project-tools'
import { createDisplayTools } from './tools/display-tools'
import { createEmailTools } from './tools/email-tools'
import { createEventEmitter } from './tools/event-emitter'
import { neutralizeDiscoveryWrites, wrapDeleteGate, wrapTestFlowGate } from './tools/flow-gate-tools'
import { createAgentSurfaceTools, createBuildPlanTools, createLocalTools, createResultTools, createStructuredOutputTool, createThinkingTools } from './tools/session-tools'
import { unwrapLazyToolChunk } from './tools/skill-tools'
import { createTaintState, extractResultText, extractUserFacingError, isSuccessResult, normalizePieceName, previousReplyReadData, TOOL_EXECUTION_TIMEOUT_MS, withToolTimeout, wrapToolsWithTaint } from './tools/tool-primitives'
import { wrapToolsWithUserWaitBarrier } from './tools/user-wait-barrier'
import { wrapWebEgress } from './tools/web-egress'
import { createImageTools, createProviderSearchTools, createScrapeTools, createSearchTools, createWebTools, falImageGenerator, providerImageGenerator } from './tools/web-media-tools'

export { AgentEventEmitter, GateDecision, TaintState } from './tools/tool-primitives'

export const agentWorkerTools = {
    wrapToolsWithTaint,
    wrapToolsWithUserWaitBarrier,
    wrapWebEgress,
    previousReplyReadData,
    createTaintState,
    createEventEmitter,
    createDisplayTools,
    createAgentSurfaceTools,
    createLocalTools,
    createResultTools,
    createCrossProjectTools,
    createProgressGuard,
    createWebTools,
    createSearchTools,
    createProviderSearchTools,
    createScrapeTools,
    createImageTools,
    falImageGenerator,
    providerImageGenerator,
    createEmailTools,
    wrapTestFlowGate,
    wrapDeleteGate,
    neutralizeDiscoveryWrites,
    createThinkingTools,
    createBuildPlanTools,
    createConfiguredPieceTools,
    createConfiguredFlowTools,
    createConfiguredKnowledgeBaseTools,
    createStructuredOutputTool,
    unwrapLazyToolChunk,
    isSuccessResult,
    extractResultText,
    extractUserFacingError,
    withToolTimeout,
    normalizePieceName,
    TOOL_EXECUTION_TIMEOUT_MS,
}

