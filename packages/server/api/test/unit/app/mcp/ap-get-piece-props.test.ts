import { PropertyType } from '@activepieces/pieces-framework'
import { McpServerType, ProjectScopedMcpServer } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getVisibility, get } = vi.hoisted(() => ({ getVisibility: vi.fn(), get: vi.fn() }))

vi.mock('../../../../src/app/pieces/metadata/piece-metadata-service', () => ({
    pieceMetadataService: () => ({ getVisibility, get }),
    getPiecePackageWithoutArchive: vi.fn(),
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
