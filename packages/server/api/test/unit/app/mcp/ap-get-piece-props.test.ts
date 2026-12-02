import { PropertyType } from '@activepieces/pieces-framework'
import { EngineResponseStatus, McpServerType, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getVisibility, get } = vi.hoisted(() => ({ getVisibility: vi.fn(), get: vi.fn() }))
const { listConnections, submitPropertyJob } = vi.hoisted(() => ({ listConnections: vi.fn(), submitPropertyJob: vi.fn() }))

vi.mock('../../../../src/app/pieces/metadata/piece-metadata-service', () => ({
    pieceMetadataService: () => ({ getVisibility, get }),
    getPiecePackageWithoutArchive: vi.fn(),
}))

vi.mock('../../../../src/app/app-connection/app-connection-service/app-connection-service', () => ({
    appConnectionService: () => ({ list: listConnections }),
}))

vi.mock('../../../../src/app/workers/user-interaction-watcher', () => ({
    userInteractionWatcher: { submitAndWaitForResponse: submitPropertyJob },
}))

import { apGetPiecePropsTool } from '../../../../src/app/mcp/tools/ap-get-piece-props'

const log = { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() } as unknown as FastifyBaseLogger

function component(name: string) {
    return { name, displayName: name, description: '', props: {}, requireAuth: false }
}

describe('ap_get_piece_props batch', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        getVisibility.mockResolvedValue(null)
        get.mockImplementation(async ({ name }: { name: string }) => ({
            name,
            version: '0.1.0',
            actions: { send_message: component('send_message'), list_channels: component('list_channels') },
            triggers: { new_message: component('new_message') },
        }))
    })

    it('loads visibility once and each distinct piece once for the whole batch', async () => {
        const tool = apGetPiecePropsTool({ type: McpServerType.PLATFORM, platformId: 'platform-1', projectId: 'project-1' } as unknown as ProjectScopedMcpServer, log)
        const result = await tool.execute({
            items: [
                { pieceName: 'slack', actionOrTriggerName: 'send_message', type: 'action' },
                { pieceName: '@activepieces/piece-slack', actionOrTriggerName: 'list_channel', type: 'action' },
                { pieceName: 'slack', actionOrTriggerName: 'new_message', type: 'trigger' },
                { pieceName: 'gmail', actionOrTriggerName: 'missing', type: 'action' },
            ],
        })

        expect(getVisibility).toHaveBeenCalledTimes(1)
        expect(get).toHaveBeenCalledTimes(2)
        expect(get).toHaveBeenCalledWith({ name: '@activepieces/piece-slack', platformId: 'platform-1', visibility: null })
        const text = result.content.map((part) => 'text' in part ? part.text : '').join('')
        expect(text).toContain('"@activepieces/piece-slack/send_message"')
        expect(text).toContain('"@activepieces/piece-slack/list_channels"')
        expect(text).toContain('"@activepieces/piece-slack/new_message"')
        expect(text).toContain('"missing" not found in "@activepieces/piece-gmail"')
    })

    it('lists every dropdown option in the text', async () => {
        const options = Array.from({ length: 30 }, (_, i) => ({ label: `Option ${i}`, value: `value-${i}` }))
        get.mockResolvedValue({
            name: '@activepieces/piece-slack',
            version: '0.1.0',
            actions: {
                send_message: {
                    ...component('send_message'),
                    props: { channel: { type: PropertyType.STATIC_DROPDOWN, displayName: 'Channel', required: true, options: { options } } },
                },
            },
            triggers: {},
        })
        const tool = apGetPiecePropsTool({ type: McpServerType.PLATFORM, platformId: 'platform-1', projectId: 'project-1' } as unknown as ProjectScopedMcpServer, log)
        const result = await tool.execute({ pieceName: 'slack', actionOrTriggerName: 'send_message', type: 'action' })

        const [first] = result.content
        const text = 'text' in first ? first.text : ''
        const schemaJson = text.slice(text.indexOf('\n{'), text.indexOf('\n\n🧪'))
        expect(schemaJson).toContain('"value-29"')
        expect(schemaJson).not.toContain('optionsTotal')
    })
})

describe('ap_get_piece_props connection ownership', () => {
    const FOREIGN_CONNECTION = 'conn-gmail-admin-oauth'
    const SHEETS_PIECE = '@activepieces/piece-google-sheets'
    const projectScoped = {
        type: McpServerType.PROJECT,
        platformId: 'platform-1',
        projectId: 'project-1',
    } as unknown as ProjectScopedMcpServer
    const args = {
        pieceName: SHEETS_PIECE,
        actionOrTriggerName: 'insert_row',
        type: 'action',
        auth: FOREIGN_CONNECTION,
    }

    function authedComponent(name: string) {
        return {
            name,
            displayName: name,
            description: '',
            requireAuth: true,
            props: {
                spreadsheet: {
                    type: PropertyType.DROPDOWN,
                    displayName: 'Spreadsheet',
                    required: true,
                    refreshers: ['auth'],
                },
            },
        }
    }

    function resultText(result: { content: Array<{ type: string, text?: string }> }): string {
        return result.content.map((part) => part.text ?? '').join('\n')
    }

    beforeEach(() => {
        vi.clearAllMocks()
        getVisibility.mockResolvedValue(null)
        get.mockImplementation(async () => ({
            name: SHEETS_PIECE,
            version: '0.1.0',
            auth: { type: 'SECRET_TEXT' },
            actions: { insert_row: authedComponent('insert_row') },
            triggers: {},
        }))
        submitPropertyJob.mockResolvedValue({
            status: EngineResponseStatus.OK,
            response: { options: [{ label: 'Sheet 1', value: 'sheet-1' }] },
        })
    })

    it('resolves props with a connection that belongs to the requested piece', async () => {
        listConnections.mockResolvedValue({
            data: [{ externalId: FOREIGN_CONNECTION, pieceName: SHEETS_PIECE }],
        })
        const tool = apGetPiecePropsTool(projectScoped, log)

        const result = await tool.execute(args)

        expect(resultText(result)).toContain('schema for')
        expect(submitPropertyJob).toHaveBeenCalledTimes(1)
        expect(submitPropertyJob.mock.calls[0][0].input.auth).toBe(`{{connections['${FOREIGN_CONNECTION}']}}`)
    })

    it('refuses a connection that belongs to another piece', async () => {
        listConnections.mockResolvedValue({
            data: [{ externalId: FOREIGN_CONNECTION, pieceName: '@activepieces/piece-gmail' }],
        })
        const tool = apGetPiecePropsTool(projectScoped, log)

        const result = await tool.execute(args)

        expect(resultText(result)).toContain('does not belong to piece')
        expect(submitPropertyJob).not.toHaveBeenCalled()
    })

    it('denies the credential when the ownership lookup fails', async () => {
        listConnections.mockRejectedValue(new Error('timeout exceeded when trying to connect'))
        const tool = apGetPiecePropsTool(projectScoped, log)

        const result = await tool.execute(args)

        expect(resultText(result)).toContain('Could not verify that connection')
        expect(submitPropertyJob).not.toHaveBeenCalled()
    })
})
