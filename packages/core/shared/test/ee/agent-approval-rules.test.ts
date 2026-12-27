import { describe, expect, it } from 'vitest'
import { AgentRunSource } from '@activepieces/core-execution'
import { agentApprovalRules } from '../../src/lib/ee/agent/approval-rules'

describe('agentApprovalRules.shouldAsk', () => {
    it.each(['ap_delete_records', 'ap_delete_table', 'ap_delete_flow', 'ap_platform_write'])('always asks before %s', (toolName) => {
        expect(agentApprovalRules.ruleFor(toolName)).toBe('always')
        expect(agentApprovalRules.shouldAsk({ toolName })).toBe(true)
    })

    it('asks before ap_manage_fields only for a delete, and when the operation is unknown', () => {
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_manage_fields', context: { operation: 'DELETE' } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_manage_fields', context: { operation: 'UPDATE' } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_manage_fields' })).toBe(true)
    })

    it.each(['ap_create_agent', 'ap_update_agent', 'ap_add_agent_tool', 'ap_remove_agent_tool'])('never asks before %s in the assistant chat, even on a tainted turn', (toolName) => {
        expect(agentApprovalRules.shouldAsk({ toolName, context: { source: AgentRunSource.CHAT, tainted: true } })).toBe(false)
    })

    it.each([AgentRunSource.AGENT, AgentRunSource.AGENT_BUILDER])('asks before an agent change on a tainted %s turn only', (source) => {
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_update_agent', context: { source, tainted: true } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_update_agent', context: { source, tainted: false } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_update_agent', context: { source } })).toBe(true)
    })

    it('never asks before publishing, even on a tainted turn', () => {
        expect(agentApprovalRules.ruleFor('ap_lock_and_publish')).toBe('never')
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_lock_and_publish', context: { tainted: true } })).toBe(false)
    })

    it('never asks before a tool that is not in the table', () => {
        expect(agentApprovalRules.ruleFor('ap_explore_data')).toBe('never')
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_build_flow', context: { tainted: true } })).toBe(false)
    })

    it('asks before ap_remember on a tainted turn, and when taint is unknown', () => {
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_remember', context: { tainted: true } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_remember', context: { tainted: false } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_remember' })).toBe(true)
    })

    it('asks before ap_execute_action by the action classification', () => {
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action', context: { action: { actionName: 'send_message' } } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action', context: { action: { actionName: 'get_rows' } } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action', context: { action: { actionName: 'do_thing', needsConfirmation: false } } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action', context: { tainted: true, action: { actionName: 'do_thing', needsConfirmation: false } } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action', context: { action: { actionName: 'mark_as_read', declaredReadOnly: false } } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action', context: { action: { actionName: 'custom_api_call', input: { method: 'GET' } } } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_execute_action' })).toBe(true)
    })

    it('asks before ap_test_flow when the flow has write steps or the check failed', () => {
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_test_flow', context: { flowWriteCheck: { failed: false, hasWrites: true } } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_test_flow', context: { flowWriteCheck: { failed: true, hasWrites: false } } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_test_flow', context: { flowWriteCheck: { failed: false, hasWrites: false } } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_test_flow' })).toBe(true)
    })

    it('asks before ap_send_email only when a recipient is not the user', () => {
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_send_email', context: { email: { to: [' Me@Example.com '], userEmail: 'me@example.com' } } })).toBe(false)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_send_email', context: { email: { to: ['me@example.com', 'other@example.com'], userEmail: 'me@example.com' } } })).toBe(true)
        expect(agentApprovalRules.shouldAsk({ toolName: 'ap_send_email' })).toBe(true)
    })
})

describe('agentApprovalRules.toolsThatMayAsk', () => {
    it('lists every tool whose rule can ask, and none that never ask', () => {
        expect(agentApprovalRules.toolsThatMayAsk().sort()).toEqual([
            'ap_add_agent_tool',
            'ap_create_agent',
            'ap_delete_flow',
            'ap_delete_records',
            'ap_delete_table',
            'ap_execute_action',
            'ap_manage_fields',
            'ap_platform_write',
            'ap_remember',
            'ap_remove_agent_tool',
            'ap_send_email',
            'ap_test_flow',
            'ap_update_agent',
            'browser_reopen',
            'browser_request_approval',
        ])
    })
})
