import { tool, ToolSet } from 'ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { replay } from './replay'
import { scriptedUser, ScriptedUser } from './scripted-user'
import { evalToolSet } from './tool-set'

describe('evalToolSet.build', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.unstubAllEnvs()
    })

    it('offers ap_set_build_plan to the agent', () => {
        const tools = buildWith({ mcpTools: {} })
        expect(tools['ap_set_build_plan']?.execute).toBeDefined()
    })

    it('runs the build card hook on flow tool results like production', async () => {
        const tools = buildWith({
            mcpTools: {
                ap_build_flow: tool({
                    inputSchema: z.object({}),
                    execute: async () => ({ content: [{ type: 'text', text: 'Built.' }] }),
                }),
            },
        })
        const result = await tools['ap_build_flow']?.execute?.({}, { toolCallId: 'call-1', messages: [], context: undefined })
        expect(JSON.stringify(result)).toContain('No build card is showing')
    })

    it('stores the connection the scripted user picks on the dev server', async () => {
        vi.stubEnv('AP_API_KEY', 'eval-key')
        const requests: unknown[] = []
        vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
            requests.push(JSON.parse(init.body))
            return new Response(JSON.stringify({ result: { success: true } }), { status: 200 })
        })
        const user = scriptedUser.create({
            answers: { questions: null, connections: {} },
            listConnections: async () => [{ externalId: 'gmail-conn', displayName: 'Work Gmail', status: 'ACTIVE' }],
            projectId: EVAL_PROJECT_ID,
        })
        const tools = buildWith({ mcpTools: {}, user })
        await tools['ap_show_connection_picker']?.execute?.({ piece: 'gmail', displayName: 'Gmail' }, { toolCallId: 'call-1', messages: [], context: undefined })

        expect(requests).toContainEqual({
            toolName: '__store_selected_connection',
            toolInput: { pieceName: '@activepieces/piece-gmail', connectionExternalId: 'gmail-conn', label: 'Work Gmail', projectId: EVAL_PROJECT_ID },
            conversationId: 'eval-conversation',
        })
    })

    it('turns a connection pick the dev server could not save into a run note', async () => {
        vi.stubEnv('AP_API_KEY', 'eval-key')
        vi.stubGlobal('fetch', async () => new Response('conversation not found', { status: 404 }))
        const user = scriptedUser.create({
            answers: { questions: null, connections: {} },
            listConnections: async () => [{ externalId: 'gmail-conn', displayName: 'Work Gmail', status: 'ACTIVE' }],
            projectId: EVAL_PROJECT_ID,
        })
        const notes: string[] = []
        const tools = buildWith({ mcpTools: {}, user, onNote: (note) => {
            notes.push(note)
        } })
        await tools['ap_show_connection_picker']?.execute?.({ piece: 'gmail', displayName: 'Gmail' }, { toolCallId: 'call-1', messages: [], context: undefined })

        expect(notes).toEqual([expect.stringContaining('could not save the scripted connection pick "Work Gmail" for @activepieces/piece-gmail')])
        expect(notes[0]).toContain('404 conversation not found')
    })

    it('stops calls to a piece with no connection like production, until the scripted user picks one', async () => {
        vi.stubEnv('AP_API_KEY', 'eval-key')
        const executed: string[] = []
        vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
            const { toolName } = JSON.parse(init.body)
            executed.push(toolName)
            const result = toolName === 'ap_execute_action'
                ? { success: false, missingConnection: true, error: '❌ No Gmail account is selected in this conversation.' }
                : true
            return new Response(JSON.stringify({ result }), { status: 200 })
        })
        const user = scriptedUser.create({
            answers: { questions: null, connections: {} },
            listConnections: async () => [{ externalId: 'gmail-conn', displayName: 'Work Gmail', status: 'ACTIVE' }],
            projectId: EVAL_PROJECT_ID,
        })
        const tools = buildWith({ mcpTools: {}, user })
        const search = (toolCallId: string): Promise<unknown> => Promise.resolve(tools['ap_execute_action']?.execute?.({ pieceName: '@activepieces/piece-gmail', actionName: 'gmail_search_mail', input: { subject: toolCallId } }, { toolCallId, messages: [], context: undefined }))
        const runs = (): number => executed.filter((toolName) => toolName === 'ap_execute_action').length

        await search('s1')
        await search('s2')
        const blocked = await search('s3')
        expect(JSON.stringify(blocked)).toContain('Stop calling')
        expect(runs()).toBe(2)
        expect(executed).toContain('__action_requires_auth')

        await tools['ap_show_connection_picker']?.execute?.({ piece: 'gmail', displayName: 'Gmail' }, { toolCallId: 'pick-1', messages: [], context: undefined })
        await search('s4')
        expect(runs()).toBe(3)
    })
})

function buildWith({ mcpTools, user = null, onNote }: { mcpTools: ToolSet, user?: ScriptedUser | null, onNote?: (note: string) => void }): ToolSet {
    return evalToolSet.build({
        mcp: { toolSet: mcpTools, close: async () => {}, projectId: EVAL_PROJECT_ID, projectName: 'Eval project', conversationId: 'eval-conversation' },
        caseReplay: replay.create({ recordedToolCalls: [] }),
        auth: {},
        mode: 'live',
        user,
        onNote,
    })
}

const EVAL_PROJECT_ID = 'proj-real-1'
