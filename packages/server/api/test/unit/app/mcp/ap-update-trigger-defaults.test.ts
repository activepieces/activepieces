import { PropertyType } from '@activepieces/pieces-framework'
import { FlowTriggerType } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockUpdate, mockGetPiece } = vi.hoisted(() => ({
    mockUpdate: vi.fn(),
    mockGetPiece: vi.fn(),
}))

vi.mock('../../../../src/app/flows/flow/flow.service', () => ({
    flowService: () => ({
        getOnePopulated: vi.fn().mockResolvedValue({ id: 'flow-1', publishedVersionId: null, version: { trigger: { name: 'trigger', type: FlowTriggerType.EMPTY, settings: {} } } }),
        update: mockUpdate,
    }),
}))

vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: () => ({ getOneOrThrow: vi.fn().mockResolvedValue({ id: 'proj-1', platformId: 'plat-1' }) }),
}))

vi.mock('../../../../src/app/pieces/metadata/piece-metadata-service', () => ({
    pieceMetadataService: () => ({ getOrThrow: mockGetPiece }),
}))

vi.mock('../../../../src/app/mcp/tools/build-flow-review', () => ({
    buildFlowReview: { flowState: vi.fn().mockReturnValue({}) },
}))

vi.mock('../../../../src/app/mcp/tools/mcp-utils', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../../src/app/mcp/tools/mcp-utils')>()
    return {
        mcpUtils: {
            ...actual.mcpUtils,
            resolveLatestPieceVersion: vi.fn().mockResolvedValue({ pieceVersion: '0.1.0', normalizedPieceName: '@activepieces/piece-sheets' }),
            keepKnownInputProps: vi.fn().mockImplementation(async ({ input }: { input: Record<string, unknown> }) => ({ input, error: null })),
            resolveDynamicPropertySettings: vi.fn().mockResolvedValue({}),
        },
    }
})

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }

async function updateTrigger({ input }: { input: Record<string, unknown> }): Promise<void> {
    const { apUpdateTriggerTool } = await import('../../../../src/app/mcp/tools/ap-update-trigger')
    await apUpdateTriggerTool({ mcp: { projectId: 'proj-1' }, userId: 'user-1' } as never, log as never).execute({
        flowId: 'flow-1',
        pieceName: '@activepieces/piece-sheets',
        triggerName: 'new_row',
        input,
    })
}

function savedInput(): Record<string, unknown> {
    return mockUpdate.mock.calls[0][0].operation.request.settings.input
}

describe('ap_update_trigger: required props with a defaultValue', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetPiece.mockResolvedValue({
            triggers: {
                new_row: {
                    props: {
                        sheet: { type: PropertyType.SHORT_TEXT, displayName: 'Sheet', required: true },
                        include_header: { type: PropertyType.CHECKBOX, displayName: 'Include Header', required: true, defaultValue: true },
                    },
                },
            },
        })
        mockUpdate.mockResolvedValue({ version: { trigger: { valid: true } } })
    })

    it('saves the default for an omitted required prop', async () => {
        await updateTrigger({ input: { sheet: 'Sheet1' } })

        expect(savedInput()).toEqual({ sheet: 'Sheet1', include_header: true })
    })

    it('keeps the value the caller provided', async () => {
        await updateTrigger({ input: { sheet: 'Sheet1', include_header: false } })

        expect(savedInput()).toEqual({ sheet: 'Sheet1', include_header: false })
    })
})
