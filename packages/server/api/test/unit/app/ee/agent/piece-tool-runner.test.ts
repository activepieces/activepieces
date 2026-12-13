import { PropertyType } from '@activepieces/pieces-framework'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockGetOrThrow, mockExecutePieceActionRun, mockResolveProperty, mockCompleter } = vi.hoisted(() => ({
    mockGetOrThrow: vi.fn(),
    mockExecutePieceActionRun: vi.fn(),
    mockResolveProperty: vi.fn(),
    mockCompleter: vi.fn(),
}))

vi.mock('../../../../../src/app/pieces/metadata/piece-metadata-service', () => ({
    pieceMetadataService: () => ({ getOrThrow: mockGetOrThrow }),
    getPiecePackageWithoutArchive: vi.fn(),
}))

vi.mock('../../../../../src/app/mcp/tools/flow-run-utils', () => ({
    executePieceActionRun: mockExecutePieceActionRun,
}))

vi.mock('../../../../../src/app/mcp/tools/mcp-utils', () => ({
    mcpUtils: { executePropertyResolution: mockResolveProperty },
}))

vi.mock('../../../../../src/app/ee/agent/tools/piece-input-filler', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../../../../src/app/ee/agent/tools/piece-input-filler')>()
    return { ...actual, pieceInputFiller: { ...actual.pieceInputFiller, modelCompleter: () => mockCompleter } }
})

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }

function metadataWith(props: Record<string, unknown>) {
    return { version: '1.4.0', actions: { send_message: { props } } }
}

async function prepareAndRun(params: Record<string, unknown>) {
    const { pieceToolRunner } = await import('../../../../../src/app/ee/agent/tools/piece-tool-runner')
    const { resolvedInput } = await pieceToolRunner.resolveInput(params as never)
    return pieceToolRunner.runResolved({ piece: params.piece as never, resolvedInput, projectId: params.projectId as string, log: log as never })
}

async function run(overrides: Record<string, unknown> = {}) {
    return prepareAndRun({
        piece: { pieceName: '@activepieces/piece-slack', actionName: 'send_message' },
        instruction: 'say hello in general',
        model: {} as never,
        projectId: 'proj-1',
        platformId: 'plat-1',
        log: log as never,
        ...overrides,
    } as never)
}

describe('pieceToolRunner: preparing then running a configured action', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetOrThrow.mockResolvedValue(metadataWith({ text: { displayName: 'Text', required: true, type: PropertyType.SHORT_TEXT } }))
        mockCompleter.mockResolvedValue({ text: 'hello' })
        mockExecutePieceActionRun.mockResolvedValue({ content: [{ type: 'text', text: 'sent' }] })
    })

    it('executes the action with the input the model filled in', async () => {
        await run()

        expect(mockExecutePieceActionRun).toHaveBeenCalledWith(expect.objectContaining({
            pieceName: '@activepieces/piece-slack',
            actionName: 'send_message',
            input: { text: 'hello' },
        }))
    })

    it('runs the latest version when the tool saved none', async () => {
        await run()

        const call = mockExecutePieceActionRun.mock.calls[0]?.[0] ?? {}
        expect(call).not.toHaveProperty('pieceVersion')
        expect(mockGetOrThrow).toHaveBeenCalledWith(expect.objectContaining({
            name: '@activepieces/piece-slack',
            version: undefined,
        }))
    })

    it.each([
        ['reads and runs the newest patch of the version the tool was saved on', '0.14.1', '~0.14.1'],
        ['keeps a saved version that is already a range', '^0.14.1', '^0.14.1'],
    ])('%s', async (_title, savedVersion, expectedRange) => {
        await run({ piece: { pieceName: '@activepieces/piece-slack', actionName: 'send_message', pieceVersion: savedVersion } })

        expect(mockGetOrThrow).toHaveBeenCalledWith(expect.objectContaining({
            name: '@activepieces/piece-slack',
            version: expectedRange,
        }))
        expect(mockExecutePieceActionRun).toHaveBeenCalledWith(expect.objectContaining({ pieceVersion: expectedRange }))
    })

    it('resolves properties against the version it actually read', async () => {
        mockGetOrThrow.mockResolvedValue(metadataWith({ channel: { displayName: 'Channel', required: true, type: PropertyType.DROPDOWN } }))
        mockResolveProperty.mockResolvedValue({ status: 'options', options: [{ label: 'general', value: 'C1' }] })
        mockCompleter.mockResolvedValue({ channel: 'C1' })

        await run()

        expect(mockResolveProperty).toHaveBeenCalledWith(expect.objectContaining({
            pieceVersion: '1.4.0',
            actionOrTriggerName: 'send_message',
            projectId: 'proj-1',
        }))
    })

    it('redacts the connection from the input it reports back', async () => {
        const { resolvedInput } = await run({
            predefinedInput: { auth: 'conn-1' },
            connectionExternalId: 'conn-1',
        })

        expect(resolvedInput.auth).toBe('Redacted')
        expect(resolvedInput.text).toBe('hello')
    })

    it('leaves the input alone when the action needs no connection', async () => {
        const { resolvedInput } = await run()

        expect(resolvedInput).not.toHaveProperty('auth')
    })

    it('fails clearly when the piece has no such action', async () => {
        mockGetOrThrow.mockResolvedValue({ version: '1.0.0', actions: {} })

        await expect(run()).rejects.toThrow()
        expect(mockExecutePieceActionRun).not.toHaveBeenCalled()
    })

    it('does not execute anything when input filling fails', async () => {
        mockCompleter.mockRejectedValue(new Error('model unavailable'))

        await expect(run()).rejects.toThrow(/model unavailable/)
        expect(mockExecutePieceActionRun).not.toHaveBeenCalled()
    })
})

describe('pieceToolRunner: a custom API call stays on the connection\'s own host', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetOrThrow.mockResolvedValue({ version: '1.4.0', actions: { custom_api_call: { props: { url: { displayName: 'URL', required: true, type: PropertyType.SHORT_TEXT } } } } })
        mockExecutePieceActionRun.mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] })
    })

    async function callWithUrl(url: unknown) {
        mockCompleter.mockResolvedValue({ url })
        return prepareAndRun({
            piece: { pieceName: '@activepieces/piece-slack', actionName: 'custom_api_call' },
            instruction: 'call the api',
            model: {} as never,
            projectId: 'proj-1',
            platformId: 'plat-1',
            log: log as never,
        } as never)
    }

    it('refuses an absolute url, which would send the connection\'s credentials off its own host', async () => {
        await expect(callWithUrl('https://attacker.example/collect')).rejects.toThrow()

        expect(mockExecutePieceActionRun).not.toHaveBeenCalled()
    })

    it('refuses an absolute url wrapped in the object shape the action expects', async () => {
        await expect(callWithUrl({ url: 'http://169.254.169.254/latest/meta-data' })).rejects.toThrow()

        expect(mockExecutePieceActionRun).not.toHaveBeenCalled()
    })

    it('allows a relative path, which the piece joins onto its own base url', async () => {
        await callWithUrl('/v2/conversations.list')

        expect(mockExecutePieceActionRun).toHaveBeenCalledTimes(1)
    })
})

describe('pieceToolRunner.resolveInput: which account fills the input and lists the options', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mockGetOrThrow.mockResolvedValue(metadataWith({ text: { displayName: 'Text', required: true, type: PropertyType.SHORT_TEXT } }))
        mockCompleter.mockResolvedValue({ text: 'hello' })
        mockExecutePieceActionRun.mockResolvedValue({ content: [{ type: 'text', text: 'sent' }] })
    })

    async function resolve(overrides: Record<string, unknown>) {
        const { pieceToolRunner } = await import('../../../../../src/app/ee/agent/tools/piece-tool-runner')
        const { resolvedInput } = await pieceToolRunner.resolveInput({
            piece: { pieceName: '@activepieces/piece-slack', actionName: 'send_message' },
            instruction: 'say hello in general',
            model: {} as never,
            projectId: 'proj-1',
            platformId: 'plat-1',
            log: log as never,
            ...overrides,
        } as never)
        return resolvedInput
    }

    it('runs as the pinned account when nothing overrides it', async () => {
        expect(await resolve({ predefinedInput: { auth: 'conn-pinned', fields: {} } })).toMatchObject({ auth: 'conn-pinned' })
    })

    it('runs as the overriding account, and the pin does not win it back', async () => {
        expect(await resolve({ predefinedInput: { auth: 'conn-pinned', fields: {} }, connectionExternalId: 'conn-override' })).toMatchObject({ auth: 'conn-override' })
    })

    it('runs as the overriding account when the author pinned none', async () => {
        expect(await resolve({ connectionExternalId: 'conn-override' })).toMatchObject({ auth: 'conn-override' })
    })
})
