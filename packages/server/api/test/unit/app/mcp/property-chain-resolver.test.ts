import { PackageType, PieceType } from '@activepieces/core-piece-types'
import { PieceMetadataModel, PiecePropertyMap, Property, PropertyType } from '@activepieces/pieces-framework'
import { McpServerType, ProjectScopedMcpServer } from '@activepieces/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { system } from '../../../../src/app/helper/system/system'
import { mcpUtils, PropertyResolutionResult } from '../../../../src/app/mcp/tools/mcp-utils'
import { propertyChainResolver, propertyOptionMatch } from '../../../../src/app/mcp/tools/property-chain-resolver'

const SPREADSHEETS = [{ label: 'Leads 2026', value: 'ss-leads' }, { label: 'Budget', value: 'ss-budget' }]
const SPREADSHEET_ID_PROP = Property.ShortText({ displayName: 'Spreadsheet ID', required: true })
const SHEETS = [{ label: 'Sheet1', value: 0 }]
const options = (list: Array<{ label: string, value: unknown }>): PropertyResolutionResult => ({ status: 'options', options: list })

describe('propertyChainResolver.walkChain', () => {
    it('resolves a dependent chain in one pass, feeding each pick into the next field', async () => {
        const inputs: Record<string, unknown>[] = []
        const resolved = await propertyChainResolver.walkChain({
            propertyChain: [{ propertyName: 'spreadsheet', match: 'leads' }, { propertyName: 'sheet' }, { propertyName: 'columns' }],
            initialInput: { auth: 'x' },
            resolveOne: async ({ item, input }) => {
                inputs.push(input)
                if (item.propertyName === 'spreadsheet') return options(SPREADSHEETS)
                if (item.propertyName === 'sheet') return options(SHEETS)
                return { status: 'dynamic', props: { name: { type: PropertyType.SHORT_TEXT, displayName: 'Name', required: true } } }
            },
        })
        expect(resolved.map((rp) => rp.resolved)).toEqual([true, true, true])
        expect(resolved[0]).toMatchObject({ selectedValue: 'ss-leads', pickedBy: 'match' })
        expect(resolved[1]).toMatchObject({ selectedValue: 0, pickedBy: 'only-option' })
        expect(resolved[2].dynamicFields).toHaveLength(1)
        expect(inputs[2]).toEqual({ auth: 'x', spreadsheet: 'ss-leads', sheet: 0 })
    })

    it('a single field is a chain of one and returns its options when nothing is chosen', async () => {
        const resolved = await propertyChainResolver.walkChain({
            propertyChain: [{ propertyName: 'spreadsheet' }],
            initialInput: {},
            resolveOne: async () => options(SPREADSHEETS),
        })
        expect(resolved).toEqual([{ propertyName: 'spreadsheet', options: SPREADSHEETS, resolved: false }])
    })

    it('wraps a multi-select pick in an array for the result and the next field, and keeps a given value as sent', async () => {
        const inputs: Record<string, unknown>[] = []
        const resolved = await propertyChainResolver.walkChain({
            propertyChain: [{ propertyName: 'tags', match: 'budget' }, { propertyName: 'categories', selectedValue: '{{step_1.categories}}' }, { propertyName: 'sheet' }],
            initialInput: {},
            multiSelectProperties: new Set(['tags', 'categories']),
            resolveOne: async ({ item, input }) => {
                inputs.push(input)
                return item.propertyName === 'tags' ? options(SPREADSHEETS) : options(SHEETS)
            },
        })
        expect(resolved.map((rp) => rp.selectedValue)).toEqual([['ss-budget'], '{{step_1.categories}}', 0])
        expect(inputs[1]).toEqual({ tags: ['ss-budget'], categories: '{{step_1.categories}}' })
    })

    it('stops at a failed field', async () => {
        const resolved = await propertyChainResolver.walkChain({
            propertyChain: [{ propertyName: 'a', selectedValue: '1' }, { propertyName: 'b' }, { propertyName: 'c' }],
            initialInput: {},
            resolveOne: async ({ item }) => item.propertyName === 'a' ? options(SPREADSHEETS) : { status: 'failed', message: 'down' },
        })
        expect(resolved).toHaveLength(2)
        expect(resolved[1].error).toContain('Could not resolve options')
    })
})

describe('propertyChainResolver.resolve — fields with no options', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it.each([
        { propertyName: 'spreadsheet_id', prop: SPREADSHEET_ID_PROP, expected: ['"spreadsheet_id" is a short text field'] },
        { propertyName: 'sheet_id', prop: Property.Number({ displayName: 'Sheet ID', required: true }), expected: ['"sheet_id" is a number field'] },
        { propertyName: 'aiProviderModel', prop: Property.Object({ displayName: 'Model', required: true }), expected: ['{"provider"', '{"modelTierId"', 'ap_list_ai_models'] },
    ])('answers $propertyName directly without sending a worker job', async ({ propertyName, prop, expected }) => {
        const execute = stubLookup({ props: { [propertyName]: prop } })

        const result = await resolveChain([{ propertyName }])

        expect(execute).not.toHaveBeenCalled()
        expected.forEach((part) => expect(result.text).toContain(part))
        expect(result.text).not.toContain('Could not resolve')
        expect(result.text).not.toContain('⚠️')
    })

    it('still resolves a dropdown that follows a given text value in the chain', async () => {
        const execute = stubLookup({ props: { spreadsheet_id: SPREADSHEET_ID_PROP, sheet: sheetDropdown({ refreshers: [] }) } })
        execute.mockResolvedValue(options(SHEETS))

        const result = await resolveChain([{ propertyName: 'spreadsheet_id', selectedValue: 'ss-1' }, { propertyName: 'sheet' }])

        expect(execute).toHaveBeenCalledTimes(1)
        expect(execute.mock.calls[0][0].input).toMatchObject({ spreadsheet_id: 'ss-1' })
        expect(result.text).toContain('picked "Sheet1"')
    })

    it('stops at a text field only when a later field refreshes on it', async () => {
        const execute = stubLookup({ props: { spreadsheet_id: SPREADSHEET_ID_PROP, sheet: sheetDropdown({ refreshers: ['spreadsheet_id'] }) } })
        execute.mockResolvedValue(options(SHEETS))

        const result = await resolveChain([{ propertyName: 'spreadsheet_id' }, { propertyName: 'sheet' }])

        expect(execute).not.toHaveBeenCalled()
        expect(result.text).not.toContain('sheet:')
    })

    it('reads a static dropdown\'s options from the piece metadata without a worker job', async () => {
        const execute = stubLookup({ props: { mode: Property.StaticDropdown({ displayName: 'Mode', required: true, options: { options: [{ label: 'Fast', value: 'fast' }, { label: 'Slow', value: 'slow' }] } }) } })

        const result = await resolveChain([{ propertyName: 'mode', match: 'slow' }])

        expect(execute).not.toHaveBeenCalled()
        expect(result.text).toContain('picked "Slow"')
    })

    it('reports a dropdown whose lookup genuinely fails', async () => {
        const execute = stubLookup({ props: { sheet: sheetDropdown({ refreshers: [] }) } })
        execute.mockResolvedValue({ status: 'failed', message: 'down' })

        const result = await resolveChain([{ propertyName: 'sheet' }])

        expect(execute).toHaveBeenCalledTimes(1)
        expect(result.text).toContain('Could not resolve options')
    })
})

describe('propertyChainResolver.walkChain — a field with no options in the middle', () => {
    const resolveOne = async ({ item }: { item: { propertyName: string } }): Promise<PropertyResolutionResult | { status: 'direct', hint: string }> =>
        item.propertyName === 'spreadsheet_id' ? { status: 'direct', hint: 'pass it directly' } : options(SHEETS)

    it.each([
        { scenario: 'moves on when nothing later depends on it', initialInput: {}, neededLater: new Set<string>(), expected: ['spreadsheet_id', 'sheet'] },
        { scenario: 'moves on when a later field depends on it and its value is already in the input', initialInput: { spreadsheet_id: 'ss-1' }, neededLater: new Set(['spreadsheet_id']), expected: ['spreadsheet_id', 'sheet'] },
        { scenario: 'stops when a later field depends on it and no value was given', initialInput: {}, neededLater: new Set(['spreadsheet_id']), expected: ['spreadsheet_id'] },
    ])('$scenario', async ({ initialInput, neededLater, expected }) => {
        const resolved = await propertyChainResolver.walkChain({
            propertyChain: [{ propertyName: 'spreadsheet_id' }, { propertyName: 'sheet' }],
            initialInput,
            resolveOne,
            neededLater,
        })
        expect(resolved.map((rp) => rp.propertyName)).toEqual(expected)
        expect(resolved[0]).toEqual({ propertyName: 'spreadsheet_id', hint: 'pass it directly', resolved: false })
    })
})

describe('propertyChainResolver.summarize', () => {
    it('lists unresolved options with their values in the text', () => {
        const text = propertyChainResolver.summarize({ resolvedProperties: [{ propertyName: 'spreadsheet', options: SPREADSHEETS, resolved: false }], needsAuth: true, hasAuth: true })
        expect(text).toContain('ss-leads')
        expect(text).toContain('"value"')
    })

    it('explains empty options by whether a connection was passed', () => {
        const empty = [{ propertyName: 'channel', options: [], resolved: false }]
        expect(propertyChainResolver.summarize({ resolvedProperties: empty, needsAuth: true, hasAuth: false })).toContain('Pass the connection externalId as auth')
        expect(propertyChainResolver.summarize({ resolvedProperties: empty, needsAuth: true, hasAuth: true })).toContain('wrong/expired')
        expect(propertyChainResolver.summarize({ resolvedProperties: empty, needsAuth: false, hasAuth: false })).toContain('no options found')
    })
})

const SHEET_OPTIONS = [
    { label: 'Sales', value: 'sheet-sales' },
    { label: 'Sales leads 2026', value: 'sheet-leads' },
    { label: 'Marketing', value: 'sheet-marketing' },
]

describe('propertyOptionMatch.choose', () => {
    it('picks the only option without needing a name', () => {
        expect(propertyOptionMatch.choose({ options: [{ label: 'Sheet1', value: 0 }], match: undefined })).toMatchObject({ picked: { value: 0 }, reason: 'only-option' })
    })

    it('prefers an exact name over one that only contains it', () => {
        expect(propertyOptionMatch.choose({ options: SHEET_OPTIONS, match: 'sales' })).toMatchObject({ picked: { value: 'sheet-sales' }, reason: 'match' })
    })

    it('matches on the words the user used, ignoring case and punctuation', () => {
        expect(propertyOptionMatch.choose({ options: SHEET_OPTIONS, match: 'Leads' })).toMatchObject({ picked: { value: 'sheet-leads' } })
    })

    it('does not guess between equally good matches, and returns them', () => {
        const options = [{ label: 'Leads (old)', value: 1 }, { label: 'Leads (new)', value: 2 }, { label: 'Billing', value: 3 }]

        const choice = propertyOptionMatch.choose({ options, match: 'leads' })

        expect(choice.picked).toBeUndefined()
        expect(choice.candidates.map((option) => option.value)).toEqual([1, 2])
    })

    it('picks nothing without a name when there are several options', () => {
        expect(propertyOptionMatch.choose({ options: SHEET_OPTIONS, match: undefined })).toEqual({ candidates: [] })
    })

    it('never matches an option with an empty label', () => {
        expect(propertyOptionMatch.choose({ options: [{ label: '', value: 'x' }, { label: 'Other', value: 'y' }], match: 'leads' })).toEqual({ candidates: [] })
    })
})

function sheetDropdown({ refreshers }: { refreshers: string[] }): PiecePropertyMap[string] {
    return Property.Dropdown({ auth: undefined, displayName: 'Sheet', required: true, refreshers, options: async () => ({ options: [] }) })
}

function stubLookup({ props }: { props: PiecePropertyMap }) {
    vi.spyOn(mcpUtils, 'resolvePlatformId').mockResolvedValue('platform-1')
    vi.spyOn(mcpUtils, 'lookupPieceComponent').mockResolvedValue({
        piece: TEST_PIECE,
        component: { props, requireAuth: false, name: 'act', displayName: 'Act', description: '' },
        pieceName: TEST_PIECE.name,
    })
    return vi.spyOn(mcpUtils, 'executePropertyResolution').mockResolvedValue({ status: 'failed', message: 'no options' })
}

async function resolveChain(propertyChain: Array<{ propertyName: string, selectedValue?: unknown, match?: string }>): Promise<{ text: string }> {
    const result = await propertyChainResolver.resolve({ mcp: TEST_MCP, log: system.globalLogger(), pieceName: TEST_PIECE.name, actionOrTriggerName: 'act', type: 'action', propertyChain, auth: undefined, currentInput: undefined })
    return { text: result.content.map((part) => part.text).join('\n') }
}

const TEST_PIECE: PieceMetadataModel = {
    name: '@activepieces/piece-test',
    displayName: 'Test',
    logoUrl: '',
    description: '',
    authors: [],
    version: '0.1.0',
    actions: {},
    triggers: {},
    contextInfo: undefined,
    projectUsage: 0,
    pieceType: PieceType.OFFICIAL,
    packageType: PackageType.REGISTRY,
}

const TEST_MCP: ProjectScopedMcpServer = {
    id: 'mcp-1',
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    projectId: 'project-1',
    platformId: 'platform-1',
    type: McpServerType.PROJECT,
    token: 'token',
    disabledTools: [],
}
