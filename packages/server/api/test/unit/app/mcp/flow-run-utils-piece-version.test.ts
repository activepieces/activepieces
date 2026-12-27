import { PropertyType } from '@activepieces/pieces-framework'
import { FlowRunStatus } from '@activepieces/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockLookup, mockFillDefaults, mockRun } = vi.hoisted(() => ({
    mockLookup: vi.fn(),
    mockFillDefaults: vi.fn(),
    mockRun: vi.fn(),
}))

vi.mock('../../../../src/app/mcp/tools/mcp-utils', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../../src/app/mcp/tools/mcp-utils')>()
    return { mcpUtils: { ...actual.mcpUtils, lookupPieceComponent: mockLookup, fillDefaultsForMissingOptionalProps: mockFillDefaults } }
})

vi.mock('../../../../src/app/project/project-service', () => ({
    projectService: () => ({ getOneOrThrow: vi.fn().mockResolvedValue({ id: 'proj-1', platformId: 'plat-1' }) }),
}))

vi.mock('../../../../src/app/action-run/action-run.service', () => ({
    actionRunService: () => ({ run: mockRun }),
}))

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }

async function runAction(overrides: Record<string, unknown> = {}) {
    const { executePieceActionRun } = await import('../../../../src/app/mcp/tools/flow-run-utils')
    return executePieceActionRun({
        projectId: 'proj-1',
        pieceName: '@activepieces/piece-slack',
        actionName: 'send_message',
        input: { text: 'hello' },
        log: log as never,
        ...overrides,
    })
}

function expectRunPieceVersion({ pieceVersion }: { pieceVersion: string }): void {
    expect(mockRun).toHaveBeenCalledTimes(1)
    expect(mockRun.mock.calls[0][0].step.settings).toMatchObject({ pieceVersion })
}

describe('executePieceActionRun: which piece version validates and runs', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockLookup.mockResolvedValue({
            piece: { version: '0.14.3', auth: undefined },
            component: { name: 'send_message', displayName: 'Send Message', requireAuth: false, props: {} },
            pieceName: '@activepieces/piece-slack',
        })
        mockFillDefaults.mockResolvedValue(undefined)
        mockRun.mockResolvedValue({ id: 'run-1', status: FlowRunStatus.SUCCEEDED, output: { ok: true }, logs: null, errorMessage: null, neverStarted: false })
    })

    it('looks up the requested version and runs the exact version it resolved to', async () => {
        await runAction({ pieceVersion: '~0.14.1', input: {} })

        expect(mockLookup).toHaveBeenCalledWith(expect.objectContaining({ version: '~0.14.1' }))
        expect(mockFillDefaults).toHaveBeenCalledWith(expect.objectContaining({ settings: expect.objectContaining({ pieceVersion: '0.14.3' }) }))
        expectRunPieceVersion({ pieceVersion: '0.14.3' })
    })

    it('looks up the latest version when none is requested', async () => {
        await runAction({ input: {} })

        expect(mockLookup.mock.calls[0]?.[0]).not.toHaveProperty('version')
        expectRunPieceVersion({ pieceVersion: '0.14.3' })
    })
})

describe('executePieceActionRun: required props with a defaultValue', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockLookup.mockResolvedValue({
            piece: { version: '0.14.3', auth: undefined },
            component: {
                name: 'get_values',
                displayName: 'Get Values',
                requireAuth: false,
                props: {
                    range: { type: PropertyType.SHORT_TEXT, displayName: 'Range', required: true },
                    value_render_option: { type: PropertyType.STATIC_DROPDOWN, displayName: 'Value Render Option', required: true, defaultValue: 'FORMATTED_VALUE', options: { options: [{ label: 'Formatted', value: 'FORMATTED_VALUE' }, { label: 'Raw', value: 'UNFORMATTED_VALUE' }] } },
                },
            },
            pieceName: '@activepieces/piece-google-sheets',
        })
        mockFillDefaults.mockResolvedValue(undefined)
        mockRun.mockResolvedValue({ id: 'run-1', status: FlowRunStatus.SUCCEEDED, output: { ok: true }, logs: null, errorMessage: null, neverStarted: false })
    })

    it('runs with the default filled into the input instead of refusing', async () => {
        await runAction({ input: { range: 'A1:B2' } })

        expect(mockRun).toHaveBeenCalledTimes(1)
        expect(mockRun.mock.calls[0][0].step.settings.input).toMatchObject({ range: 'A1:B2', value_render_option: 'FORMATTED_VALUE' })
    })

    it('keeps the value the caller provided', async () => {
        await runAction({ input: { range: 'A1:B2', value_render_option: 'UNFORMATTED_VALUE' } })

        expect(mockRun.mock.calls[0][0].step.settings.input).toMatchObject({ value_render_option: 'UNFORMATTED_VALUE' })
    })
})
