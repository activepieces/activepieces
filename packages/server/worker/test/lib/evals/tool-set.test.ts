import { largeResultUtils } from '@activepieces/server-utils'
import { tool, ToolSet } from 'ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { boundToolOutputs } from '../../../src/lib/execute/jobs/ee/agent/run-agent-turn'
import { replay, Replay, ReplayMode } from './replay'
import { scriptedUser, ScriptedUser } from './scripted-user'
import { EvalResultStore, evalToolSet } from './tool-set'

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
    it('cuts a large recorded result, saves it in the run store and reads it back with ap_read_result', async () => {
        const flows = Array.from({ length: 400 }, (_, index) => ({ id: `flow-${index}`, displayName: `Flow ${index}`, notes: 'x'.repeat(200) }))
        const recorded = { content: [{ type: 'text', text: JSON.stringify(flows) }] }
        const resultStore = evalToolSet.createResultStore()
        const built = buildWith({
            mcpTools: {
                ap_list_flows: tool({
                    inputSchema: z.object({}),
                    execute: async () => ({ content: [] }),
                }),
            },
            mode: 'replay',
            caseReplay: replay.create({ recordedToolCalls: [{ toolName: 'ap_list_flows', input: {}, output: recorded }] }),
            resultStore,
        })
        const tools = boundToolOutputs({ tools: built, saveFullOutput: resultStore.saveFullOutput, onCut: () => {} })

        const cut = await tools['ap_list_flows']?.execute?.({}, { toolCallId: 'call-1', messages: [], context: undefined })
        const fileId = largeResultUtils.savedFileIdOf(cut)
        expect(JSON.stringify(cut).length).toBeLessThan(JSON.stringify(recorded).length)
        expect(fileId).toBe('evalfile_1')
        expect((await resultStore.readFile('evalfile_1')).toString('utf8')).toContain('flow-399')

        const read = await tools['ap_read_result']?.execute?.({ fileId, where: { id: 'flow-399' }, fields: ['displayName'] }, { toolCallId: 'call-2', messages: [], context: undefined })
        expect(JSON.stringify(read)).toContain('Flow 399')
    })
})

function buildWith({ mcpTools, user = null, onNote, mode = 'live', caseReplay = replay.create({ recordedToolCalls: [] }), resultStore = evalToolSet.createResultStore() }: { mcpTools: ToolSet, user?: ScriptedUser | null, onNote?: (note: string) => void, mode?: ReplayMode, caseReplay?: Replay, resultStore?: EvalResultStore }): ToolSet {
    return evalToolSet.build({
        mcp: { toolSet: mcpTools, close: async () => {}, projectId: EVAL_PROJECT_ID, projectName: 'Eval project', conversationId: 'eval-conversation' },
        caseReplay,
        auth: {},
        mode,
        user,
        resultStore,
        onNote,
    })
}

const EVAL_PROJECT_ID = 'proj-real-1'
