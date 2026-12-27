import { AgentRunSource } from '@activepieces/core-execution'
import { agentToolClassification } from './tool-classification'

function ruleFor(toolName: string): AgentApprovalRule {
    return AGENT_APPROVAL_RULES[toolName] ?? 'never'
}

function shouldAsk({ toolName, context = {} }: { toolName: string, context?: AgentApprovalContext }): boolean {
    switch (ruleFor(toolName)) {
        case 'always':
            return true
        case 'never':
            return false
        case 'whenDeleteOperation':
            return context.operation === undefined || context.operation === 'DELETE'
        case 'whenTainted':
            return context.tainted !== false
        case 'whenTaintedOutsideChat':
            return context.source !== AgentRunSource.CHAT && context.tainted !== false
        case 'byActionClassification':
            return context.action === undefined || agentToolClassification.requiresActionPreview({ ...context.action, tainted: context.tainted })
        case 'whenFlowHasWriteSteps':
            return context.flowWriteCheck === undefined || context.flowWriteCheck.failed || context.flowWriteCheck.hasWrites
        case 'whenExternalRecipient':
            return context.email === undefined || hasExternalRecipient(context.email)
    }
}

function toolsThatMayAsk(): string[] {
    return Object.entries(AGENT_APPROVAL_RULES)
        .filter(([, rule]) => rule !== 'never')
        .map(([toolName]) => toolName)
}

function hasExternalRecipient({ to, userEmail }: { to: string[], userEmail: string }): boolean {
    const self = userEmail.toLowerCase().trim()
    return to.some((email) => email.toLowerCase().trim() !== self)
}

const AGENT_APPROVAL_RULES: Readonly<Record<string, AgentApprovalRule>> = {
    ap_delete_records: 'always',
    ap_delete_table: 'always',
    ap_delete_flow: 'always',
    ap_platform_write: 'always',
    ap_manage_fields: 'whenDeleteOperation',
    ap_create_agent: 'whenTaintedOutsideChat',
    ap_update_agent: 'whenTaintedOutsideChat',
    ap_add_agent_tool: 'whenTaintedOutsideChat',
    ap_remove_agent_tool: 'whenTaintedOutsideChat',
    ap_lock_and_publish: 'never',
    ap_remember: 'whenTainted',
    ap_execute_action: 'byActionClassification',
    ap_test_flow: 'whenFlowHasWriteSteps',
    ap_send_email: 'whenExternalRecipient',
    browser_request_approval: 'always',
    browser_reopen: 'always',
}

export const agentApprovalRules = {
    ruleFor,
    shouldAsk,
    toolsThatMayAsk,
}

export type AgentApprovalRule =
    | 'always'
    | 'never'
    | 'whenDeleteOperation'
    | 'whenTainted'
    | 'whenTaintedOutsideChat'
    | 'byActionClassification'
    | 'whenFlowHasWriteSteps'
    | 'whenExternalRecipient'

export type AgentApprovalContext = {
    source?: AgentRunSource
    tainted?: boolean
    operation?: string
    action?: {
        actionName: string
        input?: Record<string, unknown>
        needsConfirmation?: boolean
        declaredReadOnly?: boolean
    }
    flowWriteCheck?: {
        failed: boolean
        hasWrites: boolean
    }
    email?: {
        to: string[]
        userEmail: string
    }
}
