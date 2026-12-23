import { Property, PropertyType } from '@activepieces/pieces-framework'
import { AiRouterAction, BranchExecutionType, EmptyTrigger, FlowActionType, FlowTriggerType, PropertyExecutionType } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import { mcpUtils } from '../../../../src/app/mcp/tools/mcp-utils'

function shortText(displayName: string) {
    return { type: PropertyType.SHORT_TEXT, displayName, required: false }
}

describe('mcpUtils.diagnosePieceProps — unknown property suggestions', () => {
    it('suggests the containing key when an abbreviation is passed (scope → store_scope)', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { store_scope: shortText('Store Scope'), key: shortText('Key') },
            input: { scope: 'PROJECT', key: 'k' },
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.unknownKeys).toContain('scope')
        const text = diagnosis.parts.join('\n')
        expect(text).toContain('did you mean \'store_scope\'?')
    })

    it('suggests the closest key for a typo within edit-distance threshold', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { store_scope: shortText('Store Scope') },
            input: { store_scop: 'PROJECT' },
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.parts.join('\n')).toContain('did you mean \'store_scope\'?')
    })

    it('does not invent a suggestion for an unrelated unknown key', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { store_scope: shortText('Store Scope') },
            input: { xyz: '1' },
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.unknownKeys).toContain('xyz')
        expect(diagnosis.parts.join('\n')).not.toContain('did you mean')
    })

    it('reports no unknown keys for a fully valid input', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { store_scope: shortText('Store Scope'), key: shortText('Key') },
            input: { store_scope: 'PROJECT', key: 'k' },
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.unknownKeys).toEqual([])
    })
})

describe('mcpUtils.flattenOutputSchemaFields — declared output schema → reference paths', () => {
    it('flattens nested objects, arrays, formats, and dynamic keys', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'id', format: 'number' },
            { key: 'author', children: [{ key: 'name' }, { key: 'email', format: 'email' }] },
            { key: 'messages', listItems: [{ key: 'text' }] },
            { key: 'dyn', dynamicKey: true },
        ])
        expect(paths).toEqual([
            'id (number)',
            'author.name',
            'author.email (email)',
            'messages[].text',
            'dyn (dynamic key)',
        ])
    })

    it('returns an empty list when there are no fields', () => {
        expect(mcpUtils.flattenOutputSchemaFields([])).toEqual([])
    })

    it('carries a field description, so the model knows how a dynamic map is keyed', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'values', dynamicKey: true, description: 'Keyed by column letter (A, B, C, …)' },
        ])
        expect(paths).toEqual(['values (dynamic key) — Keyed by column letter (A, B, C, …)'])
    })

    it('flattens arbitrarily deep schemas without dropping fields', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'l1', children: [{ key: 'l2', children: [{ key: 'l3', children: [{ key: 'l4', children: [{ key: 'l5', children: [{ key: 'l6', format: 'number' }] }] }] }] }] },
        ])
        expect(paths).toEqual(['l1.l2.l3.l4.l5.l6 (number)'])
    })

    it('drops the wrapper key of a root-array schema (value: "" means the whole output)', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'rows', value: '', listItems: [{ key: 'row' }, { key: 'rowIndex', format: 'number' }] },
        ])
        expect(paths).toEqual(['[].row', '[].rowIndex (number)'])
    })

    it('exports the value path (not the key) when they differ, mirroring the builder', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'startDateTime', value: 'start.dateTime', format: 'datetime' },
        ])
        expect(paths).toEqual(['start.dateTime (datetime)'])
    })

    it('resolves a nested value path relative to its parent prefix', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'event', children: [{ key: 'startDateTime', value: 'start.dateTime' }] },
        ])
        expect(paths).toEqual(['event.start.dateTime'])
    })

    it('emits nothing for a whole-output scalar leaf, e.g. google-drive read-file (value: "" at the root)', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'file', label: 'File URL', value: '', format: 'url' },
        ])
        expect(paths).toEqual([])
    })

    it('keeps a nested empty-value leaf at its parent path, e.g. gmail labels[] where each item IS the string', () => {
        const paths = mcpUtils.flattenOutputSchemaFields([
            { key: 'labels', listItems: [{ key: 'label', value: '' }] },
        ])
        expect(paths).toEqual(['labels[]'])
    })
})

describe('mcpUtils.describeWholeOutputSchema — whole-output scalar guidance', () => {
    it('describes a whole-output scalar schema (single root leaf with value: "")', () => {
        const description = mcpUtils.describeWholeOutputSchema({
            fields: [{ key: 'file', label: 'File URL', value: '', format: 'url' }],
        })
        expect(description).toBe('File URL (url)')
    })

    it('falls back to the key when the field has no label', () => {
        const description = mcpUtils.describeWholeOutputSchema({
            fields: [{ key: 'response', value: '' }],
        })
        expect(description).toBe('response')
    })

    it('appends the field description when present', () => {
        const description = mcpUtils.describeWholeOutputSchema({
            fields: [{ key: 'file', label: 'File URL', value: '', format: 'url', description: 'The downloaded file' }],
        })
        expect(description).toBe('File URL (url): The downloaded file')
    })

    it('returns null for a root-array wrapper (value: "" with listItems)', () => {
        const description = mcpUtils.describeWholeOutputSchema({
            fields: [{ key: 'rows', value: '', listItems: [{ key: 'row' }] }],
        })
        expect(description).toBeNull()
    })

    it('returns null for ordinary object schemas (fields with real paths)', () => {
        expect(mcpUtils.describeWholeOutputSchema({ fields: [{ key: 'id' }, { key: 'name' }] })).toBeNull()
        expect(mcpUtils.describeWholeOutputSchema({ fields: [{ key: 'id' }] })).toBeNull()
        expect(mcpUtils.describeWholeOutputSchema({ fields: [] })).toBeNull()
    })
})

describe('mcpUtils.deriveFieldPathsFromSample — trigger sample data → reference paths', () => {
    it('derives typed paths from a nested sample object with arrays', () => {
        const paths = mcpUtils.deriveFieldPathsFromSample({
            action: 'opened',
            issue: { id: 5, title: 'Bug', user: { login: 'octocat' } },
            labels: [{ name: 'bug' }],
        })
        expect(paths).toContain('action (string)')
        expect(paths).toContain('issue.id (number)')
        expect(paths).toContain('issue.title (string)')
        expect(paths).toContain('issue.user.login (string)')
        expect(paths).toContain('labels[].name (string)')
    })

    it('returns an empty list for an empty sample object', () => {
        expect(mcpUtils.deriveFieldPathsFromSample({})).toEqual([])
    })
})

function objectProp({ displayName, required }: { displayName: string, required: boolean }) {
    return { type: PropertyType.OBJECT, displayName, required }
}

function arrayProp({ displayName, required }: { displayName: string, required: boolean }) {
    return { type: PropertyType.ARRAY, displayName, required }
}

describe('mcpUtils.coerceEmptyContainerInputs — empty-able containers mean "none"', () => {
    it('fills a missing required OBJECT with {} and a missing required ARRAY with []', () => {
        const coerced = mcpUtils.coerceEmptyContainerInputs({
            props: {
                headers: objectProp({ displayName: 'Headers', required: true }),
                queryParams: objectProp({ displayName: 'Query Params', required: true }),
                tags: arrayProp({ displayName: 'Tags', required: true }),
            },
            input: { url: 'https://api.example.com' },
        })
        expect(coerced.headers).toEqual({})
        expect(coerced.queryParams).toEqual({})
        expect(coerced.tags).toEqual([])
        expect(coerced.url).toBe('https://api.example.com')
    })

    it('does not overwrite a container the caller already provided', () => {
        const coerced = mcpUtils.coerceEmptyContainerInputs({
            props: { headers: objectProp({ displayName: 'Headers', required: true }) },
            input: { headers: { 'Content-Type': 'application/json' } },
        })
        expect(coerced.headers).toEqual({ 'Content-Type': 'application/json' })
    })

    it('normalizes an empty wrong-shape container (empty [] for an OBJECT prop → {}, empty {} for an ARRAY prop → [])', () => {
        const coerced = mcpUtils.coerceEmptyContainerInputs({
            props: {
                headers: objectProp({ displayName: 'Headers', required: true }),
                queryParams: objectProp({ displayName: 'Query Params', required: true }),
                tags: arrayProp({ displayName: 'Tags', required: true }),
            },
            input: { headers: [], queryParams: [], tags: {} },
        })
        expect(coerced.headers).toEqual({})
        expect(coerced.queryParams).toEqual({})
        expect(coerced.tags).toEqual([])
    })

    it('does not clobber a non-empty wrong-shape value (leaves it for validation to flag)', () => {
        const coerced = mcpUtils.coerceEmptyContainerInputs({
            props: { headers: objectProp({ displayName: 'Headers', required: true }) },
            input: { headers: [{ key: 'X-Test', value: '1' }] },
        })
        expect(coerced.headers).toEqual([{ key: 'X-Test', value: '1' }])
    })

    it('does not touch non-container props (a missing required URL still surfaces downstream)', () => {
        const coerced = mcpUtils.coerceEmptyContainerInputs({
            props: { url: shortText('URL') },
            input: {},
        })
        expect(coerced.url).toBeUndefined()
    })
})

describe('mcpUtils.diagnosePieceProps — container coercion + hybrid teaching', () => {
    it('after coercion, required OBJECT/ARRAY are no longer flagged as missing', () => {
        const props = {
            url: { type: PropertyType.SHORT_TEXT, displayName: 'URL', required: true },
            headers: objectProp({ displayName: 'Headers', required: true }),
            queryParams: objectProp({ displayName: 'Query Params', required: true }),
        }
        const input = mcpUtils.coerceEmptyContainerInputs({ props, input: { url: 'https://api.example.com' } })
        const diagnosis = mcpUtils.diagnosePieceProps({ props, input, pieceAuth: undefined, requireAuth: false, componentType: 'action' })
        expect(diagnosis.missing).toEqual([])
    })

    it('still flags a genuinely-missing required scalar and includes its description', () => {
        const props = {
            url: { type: PropertyType.SHORT_TEXT, displayName: 'URL', required: true, description: 'The endpoint to call' },
            headers: objectProp({ displayName: 'Headers', required: true }),
        }
        const input = mcpUtils.coerceEmptyContainerInputs({ props, input: {} })
        const diagnosis = mcpUtils.diagnosePieceProps({ props, input, pieceAuth: undefined, requireAuth: false, componentType: 'action' })
        expect(diagnosis.missing.length).toBe(1)
        const text = diagnosis.parts.join('\n')
        expect(text).toContain('url')
        expect(text).toContain('The endpoint to call')
    })

    it('directs the agent to resolve dropdown/dynamic fields via tools (not the UI)', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { objectTypeId: { type: PropertyType.DROPDOWN, displayName: 'Object Type', required: true } },
            input: {},
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        const text = diagnosis.parts.join('\n')
        expect(text).toContain('ap_resolve_property_chain')
        expect(text).not.toContain('Activepieces UI')
    })
})

describe('mcpUtils.buildRequiredInputs / buildExampleInput — prepare-to-execute output', () => {
    const props = [
        { name: 'url', type: PropertyType.SHORT_TEXT, displayName: 'URL', required: true },
        { name: 'method', type: PropertyType.STATIC_DROPDOWN, displayName: 'Method', required: true, options: [{ label: 'GET', value: 'GET' }, { label: 'POST', value: 'POST' }] },
        { name: 'headers', type: PropertyType.OBJECT, displayName: 'Headers', required: true },
        { name: 'queryParams', type: PropertyType.OBJECT, displayName: 'Query Params', required: true },
        { name: 'objectTypeId', type: PropertyType.DROPDOWN, displayName: 'Object Type', required: true },
        { name: 'body', type: PropertyType.JSON, displayName: 'Body', required: false },
    ]

    it('splits required inputs into provideNow vs needsResolution (dropdowns/dynamic)', () => {
        const { provideNow, needsResolution } = mcpUtils.buildRequiredInputs({ props })
        expect(provideNow).toContain('url')
        expect(provideNow).toContain('headers')
        expect(provideNow).toContain('method')
        expect(needsResolution).toEqual(['objectTypeId'])
    })

    it('builds an example with empty containers, a first dropdown option, and a resolution sentinel for unresolved dropdowns', () => {
        const example = mcpUtils.buildExampleInput({ props })
        expect(example.headers).toEqual({})
        expect(example.queryParams).toEqual({})
        expect(example.method).toBe('GET')
        expect(example.objectTypeId).toContain('resolve with ap_resolve_property_chain')
        expect(example).not.toHaveProperty('body')
    })

    it('uses a resolved dropdown option value when options are present', () => {
        const example = mcpUtils.buildExampleInput({ props: [
            { name: 'objectTypeId', type: PropertyType.DROPDOWN, displayName: 'Object Type', required: true, options: [{ label: 'Deals', value: 'deal-uuid' }] },
        ] })
        expect(example.objectTypeId).toBe('deal-uuid')
    })
})

describe('mcpUtils.buildRequiredInputs / buildExampleInput — keep what the caller already passed', () => {
    const sheetProps = [
        { name: 'spreadsheetId', type: PropertyType.DROPDOWN, displayName: 'Spreadsheet', required: true },
        { name: 'sheetId', type: PropertyType.DROPDOWN, displayName: 'Sheet', required: true },
        { name: 'first_row_headers', type: PropertyType.CHECKBOX, displayName: 'First row headers', required: false },
        { name: 'values', type: PropertyType.DYNAMIC, displayName: 'Values', required: true },
    ]
    const providedInput = { spreadsheetId: 'sheet-123', sheetId: 7, first_row_headers: true }

    it('lists only the required keys the caller has not given under Resolve first', () => {
        const { provideNow, needsResolution } = mcpUtils.buildRequiredInputs({ props: sheetProps, providedInput })
        expect(needsResolution).toEqual(['values'])
        expect(provideNow).toEqual([])
    })

    it('keeps the caller\'s values, including optional ones, in the example', () => {
        const example = mcpUtils.buildExampleInput({ props: sheetProps, providedInput })
        expect(example).toMatchObject({ spreadsheetId: 'sheet-123', sheetId: 7, first_row_headers: true })
        expect(example.values).toContain('resolve with ap_resolve_property_chain')
    })

    it('treats an empty string or null as not given, but keeps false and 0', () => {
        const props = [
            { name: 'url', type: PropertyType.SHORT_TEXT, displayName: 'URL', required: true },
            { name: 'body', type: PropertyType.SHORT_TEXT, displayName: 'Body', required: true },
            { name: 'enabled', type: PropertyType.CHECKBOX, displayName: 'Enabled', required: true },
            { name: 'limit', type: PropertyType.NUMBER, displayName: 'Limit', required: true },
        ]
        const providedInput = { url: '', body: null, enabled: false, limit: 0 }

        expect(mcpUtils.buildRequiredInputs({ props, providedInput }).provideNow).toEqual(['url', 'body'])
        expect(mcpUtils.buildExampleInput({ props, providedInput })).toMatchObject({ url: '<URL>', enabled: false, limit: 0 })
    })

    it('fills the missing required children of a dynamic object the caller passed', () => {
        const props = [
            { name: 'markdown', type: PropertyType.CHECKBOX, displayName: 'Markdown', required: false },
            {
                name: 'dynamic',
                type: PropertyType.DYNAMIC,
                displayName: 'Options',
                required: true,
                dynamicFields: [
                    { name: 'depth', type: PropertyType.NUMBER, displayName: 'Depth', required: true, defaultValue: 1 },
                    { name: 'filter', type: PropertyType.SHORT_TEXT, displayName: 'Filter', required: false },
                ],
            },
        ]
        const providedInput = { markdown: false, dynamic: { filter: 'todo' } }

        expect(mcpUtils.buildExampleInput({ props, providedInput })).toEqual({ markdown: false, dynamic: { filter: 'todo', depth: 1 } })
        expect(mcpUtils.buildRequiredInputs({ props, providedInput }).needsResolution).toEqual(['dynamic'])
        expect(mcpUtils.buildRequiredInputs({ props, providedInput: { dynamic: { depth: 2 } } }).needsResolution).toEqual([])
    })

    it('builds the same output as before when the caller passes nothing', () => {
        expect(mcpUtils.buildRequiredInputs({ props: sheetProps })).toEqual({ provideNow: [], needsResolution: ['spreadsheetId', 'sheetId', 'values'] })
        expect(Object.keys(mcpUtils.buildExampleInput({ props: sheetProps }))).toEqual(['spreadsheetId', 'sheetId', 'values'])
    })
})

function staticDropdown({ displayName, required, values }: { displayName: string, required: boolean, values: string[] }) {
    return {
        type: PropertyType.STATIC_DROPDOWN,
        displayName,
        required,
        options: { options: values.map((v) => ({ label: v, value: v })) },
    }
}

describe('mcpUtils.diagnosePieceProps — static dropdown value validation', () => {
    it('flags a value that is not among the allowed options and lists the valid values', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { body_type: staticDropdown({ displayName: 'Body Type', required: false, values: ['none', 'json', 'raw', 'form_data'] }) },
            input: { body_type: 'JSON' },
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.invalidEnums.length).toBe(1)
        const text = diagnosis.parts.join('\n')
        expect(text).toContain('Invalid option values')
        expect(text).toContain('body_type')
        expect(text).toContain('json')
    })

    it('accepts a value that matches an allowed option', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { body_type: staticDropdown({ displayName: 'Body Type', required: false, values: ['none', 'json', 'raw'] }) },
            input: { body_type: 'json' },
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.invalidEnums).toEqual([])
    })

    it('flags an empty required dropdown as missing (not as an invalid enum) and shows the options', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({
            props: { authType: staticDropdown({ displayName: 'Authentication', required: true, values: ['NONE', 'BASIC', 'BEARER_TOKEN'] }) },
            input: {},
            pieceAuth: undefined,
            requireAuth: false,
            componentType: 'action',
        })
        expect(diagnosis.invalidEnums).toEqual([])
        expect(diagnosis.missing.length).toBe(1)
        expect(diagnosis.parts.join('\n')).toContain('NONE')
    })
})

describe('mcpUtils.classifyActionCardinality', () => {
    it('classifies find-one / get actions as single', () => {
        for (const name of ['find_record', 'find_list_entry', 'get_contact', 'get_row', 'retrieve_invoice', 'lookup_user']) {
            expect(mcpUtils.classifyActionCardinality(name), name).toBe('single')
        }
    })

    it('classifies list/search and plural-find actions as enumerate', () => {
        for (const name of ['list_records', 'search_records', 'list_contacts', 'find_records', 'search_emails', 'list_rows']) {
            expect(mcpUtils.classifyActionCardinality(name), name).toBe('enumerate')
        }
    })

    it('classifies writes and everything else as other', () => {
        for (const name of ['create_record', 'send_message', 'update_row', 'delete_contact', 'make_call']) {
            expect(mcpUtils.classifyActionCardinality(name), name).toBe('other')
        }
    })
})

describe('mcpUtils.rankActionsByIntent — cardinality bias', () => {
    const actions = [
        { name: 'find_record', displayName: 'Find Record', description: 'Find a company record', cardinality: 'single' as const },
        { name: 'list_records', displayName: 'List Records', description: 'List company records', cardinality: 'enumerate' as const },
        { name: 'create_record', displayName: 'Create Record', description: 'Create a company record', cardinality: 'other' as const },
    ]

    it('ranks the enumerate action first for a "show all" intent', () => {
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'show me all my companies' })
        expect(ranked[0]).toBe('list_records')
        expect(ranked.indexOf('list_records')).toBeLessThan(ranked.indexOf('find_record') === -1 ? Infinity : ranked.indexOf('find_record'))
    })

    it('does not apply the enumerate bias for a single-item intent', () => {
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'find the company record for Acme' })
        expect(ranked).toContain('find_record')
    })
})

describe('mcpUtils.rankActionsByIntent — AI actions and their human twins', () => {
    function action({ name, displayName, description, aiDescription, audience }: { name: string, displayName: string, description: string, aiDescription?: string, audience?: string }) {
        return { name, displayName, description, cardinality: mcpUtils.classifyActionCardinality(name), aiDescription, audience }
    }

    it('ranks an AI action above its human twin when both match the intent equally', () => {
        const actions = [
            action({ name: 'searchMessages', displayName: 'Search Messages', description: 'Search messages in the workspace' }),
            action({ name: 'slack_search_messages', displayName: 'Search Messages', description: 'Search messages in the workspace', audience: 'ai' }),
        ]
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'search messages for a keyword' })
        expect(ranked).toEqual(['slack_search_messages', 'searchMessages'])
    })

    it('keeps a matching AI action in the top 5 when its human twin and other ties come first in the piece', () => {
        const actions = [
            action({ name: 'searchFiles', displayName: 'Search', description: 'Search files' }),
            ...['one', 'two', 'three', 'four'].map((n) => action({ name: `file_${n}`, displayName: `File ${n}`, description: 'Search files' })),
            action({ name: 'drive_search_files', displayName: 'Search', description: 'Search files', audience: 'ai' }),
        ]
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'search files' })
        expect(ranked).toHaveLength(5)
        expect(ranked[0]).toBe('drive_search_files')
        expect(ranked[1]).toBe('searchFiles')
    })

    it('does not count an intent word that only appears inside another action\'s name', () => {
        const actions = [
            action({ name: 'drive_get_file', displayName: 'Get File', description: 'Get a file by ID', aiDescription: 'Resolve the ID via `drive_search_files` first.', audience: 'ai' }),
            action({ name: 'drive_create_folder', displayName: 'Create Folder', description: 'Create a folder for files', aiDescription: 'Resolve the parent ID via `drive_search_files`.', audience: 'ai' }),
            action({ name: 'drive_search_files', displayName: 'Search Files and Folders', description: 'Search a folder for files by name', audience: 'ai' }),
        ]
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'search files by name prefix' })
        expect(ranked).toEqual(['drive_search_files', 'drive_create_folder'])
    })

    it('does not count an intent word that only appears in another action\'s display name', () => {
        const actions = [
            action({ name: 'searchMessages', displayName: 'Search Messages', description: 'Search messages in the workspace' }),
            action({ name: 'slack_update_message', displayName: 'Update Message', description: 'Edit a message', aiDescription: 'Take the ts from Search Messages or Get Channel History.', audience: 'ai' }),
            action({ name: 'slack_search_messages', displayName: 'Search Messages', description: 'Search the workspace for messages', audience: 'ai' }),
        ]
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'search messages for a keyword' })
        expect(ranked).toEqual(['slack_search_messages', 'searchMessages'])
    })

    it('still counts the words in an action\'s own display name when it contains another action\'s display name', () => {
        const actions = [
            action({ name: 'send_message', displayName: 'Send Message', description: 'Send a message' }),
            action({ name: 'send_message_to_user', displayName: 'Send Message To User', description: 'Direct message a user' }),
        ]
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'send message to a user' })
        expect(ranked).toEqual(['send_message_to_user', 'send_message'])
    })

    it('keeps the piece order for equal scores when the piece has no AI actions', () => {
        const actions = [
            action({ name: 'create_row', displayName: 'Create Row', description: 'Add a row to a sheet' }),
            action({ name: 'update_row', displayName: 'Update Row', description: 'Change a row in a sheet' }),
            action({ name: 'delete_row', displayName: 'Delete Row', description: 'Remove a row from a sheet' }),
        ]
        const ranked = mcpUtils.rankActionsByIntent({ actions, forIntent: 'row in a sheet' })
        expect(ranked).toEqual(['create_row', 'update_row', 'delete_row'])
    })
})

describe('mcpUtils.resolveTransitively — collapse the discovery chain', () => {
    it('resolves a dependent chain (base → table → fields) in one pass and seeds parent values', async () => {
        const props = [
            { name: 'base', type: PropertyType.DROPDOWN, displayName: 'Base', required: true },
            { name: 'table', type: PropertyType.DROPDOWN, displayName: 'Table', required: true },
            { name: 'fields', type: PropertyType.DYNAMIC, displayName: 'Fields', required: true },
        ]
        const componentProps = {
            base: { type: PropertyType.DROPDOWN, refreshers: ['auth'] },
            table: { type: PropertyType.DROPDOWN, refreshers: ['base'] },
            fields: { type: PropertyType.DYNAMIC, refreshers: ['base', 'table'] },
        }
        const seenInputs = {}
        const resolveOne = async ({ prop, input }) => {
            seenInputs[prop.name] = { ...input }
            if (prop.name === 'fields') {
                return { status: 'dynamic', props: { city: { type: PropertyType.SHORT_TEXT, displayName: 'City', required: false } } }
            }
            return { status: 'options', options: [{ label: `${prop.name}-one`, value: `${prop.name}-1` }] }
        }

        await mcpUtils.resolveTransitively({ props, componentProps, auth: 'conn-1', providedInput: {}, resolveOne })

        // All three resolved in the single call.
        expect(props[0].options?.[0].value).toBe('base-1')
        expect(props[1].options?.[0].value).toBe('table-1')
        expect(props[2].dynamicFields?.map((f) => f.name)).toEqual(['city'])
        // table was only resolvable AFTER base's first option was seeded into the input.
        expect(seenInputs.table.base).toBe('base-1')
        expect(seenInputs.fields.table).toBe('table-1')
    })

    it('never overrides a value the caller actually provided', async () => {
        const props = [
            { name: 'base', type: PropertyType.DROPDOWN, displayName: 'Base', required: true },
            { name: 'table', type: PropertyType.DROPDOWN, displayName: 'Table', required: true },
        ]
        const componentProps = {
            base: { type: PropertyType.DROPDOWN, refreshers: ['auth'] },
            table: { type: PropertyType.DROPDOWN, refreshers: ['base'] },
        }
        const seen = {}
        const resolveOne = async ({ prop, input }) => {
            seen[prop.name] = { ...input }
            return { status: 'options', options: [{ label: 'x', value: `${prop.name}-auto` }] }
        }
        await mcpUtils.resolveTransitively({ props, componentProps, auth: 'c', providedInput: { base: 'user-chosen' }, resolveOne })
        expect(seen.table.base).toBe('user-chosen')
    })
})

describe('mcpUtils.buildExampleInput — runnable, sentinel-free once resolved', () => {
    it('uses the first resolved option (not a <resolve…> sentinel) and recurses dynamic sub-fields', () => {
        const props = [
            { name: 'channel', type: PropertyType.DROPDOWN, displayName: 'Channel', required: true, options: [{ label: 'general', value: 'C123' }] },
            { name: 'fields', type: PropertyType.DYNAMIC, displayName: 'Fields', required: true, dynamicFields: [
                { name: 'name', type: PropertyType.SHORT_TEXT, displayName: 'Name', required: true },
            ] },
        ]
        const example = mcpUtils.buildExampleInput({ props })
        const serialized = JSON.stringify(example)
        expect(serialized).not.toContain('resolve with')
        expect(example.channel).toBe('C123')
        expect(example.fields).toEqual({ name: '<Name>' })
    })
})

describe('mcpUtils — the AI model picker (aiProviderModel)', () => {
    const aiModelProp = { type: PropertyType.OBJECT, displayName: 'Model', required: true }

    it('summarizes aiProviderModel with the value shape and a pointer to ap_list_ai_models', () => {
        const [summary] = mcpUtils.buildPropSummaries({ aiProviderModel: aiModelProp })
        expect(summary.note).toContain('{"provider":"openai","model":"gpt-4o"}')
        expect(summary.note).toContain('{"modelTierId":"<tier id>"}')
        expect(summary.note).toContain('ap_list_ai_models')
    })

    it('gives aiProviderModel a provider and model example, and leaves other objects as {}', () => {
        const summaries = mcpUtils.buildPropSummaries({ aiProviderModel: aiModelProp, headers: { type: PropertyType.OBJECT, displayName: 'Headers', required: true } })
        expect(mcpUtils.buildExampleInput({ props: summaries })).toEqual({ aiProviderModel: { provider: 'openai', model: 'gpt-4o' }, headers: {} })
        expect(summaries[1].note).toBeUndefined()
    })

    it('has no direct-value hint for fields that load options, and a type-specific one for the rest', () => {
        expect(mcpUtils.directValueHint({ propertyName: 'channel', type: PropertyType.DROPDOWN })).toBeUndefined()
        expect(mcpUtils.directValueHint({ propertyName: 'fields', type: PropertyType.DYNAMIC })).toBeUndefined()
        expect(mcpUtils.directValueHint({ propertyName: 'spreadsheet_id', type: PropertyType.SHORT_TEXT })).toBe('"spreadsheet_id" is a short text field, it has no options to look up; pass the value directly.')
        expect(mcpUtils.directValueHint({ propertyName: 'aiProviderModel', type: PropertyType.OBJECT })).toContain('AI model picker')
        expect(mcpUtils.directValueHint({ propertyName: 'payload', type: PropertyType.OBJECT })).toContain('an object field')
    })
})

describe('mcpUtils.staticOptionsOf — old piece metadata', () => {
    it('skips a static dropdown stored without its options instead of throwing', () => {
        const withoutList = Property.StaticDropdown({ displayName: 'Mode', required: false, options: { options: [{ label: 'Fast', value: 'fast' }] } })
        Reflect.deleteProperty(withoutList.options, 'options')
        const withoutState = Property.StaticDropdown({ displayName: 'Mode', required: false, options: { options: [] } })
        Reflect.deleteProperty(withoutState, 'options')

        expect(mcpUtils.staticOptionsOf(withoutList)).toBeUndefined()
        expect(mcpUtils.staticOptionsOf(withoutState)).toBeUndefined()
        expect(mcpUtils.buildPropSummaries({ mode: withoutList })[0].options).toBeUndefined()
    })
})

describe('mcpUtils.resolveRouterStep', () => {
    const aiRouter: AiRouterAction = {
        name: 'ai_router',
        displayName: 'AI Router',
        type: FlowActionType.AI_ROUTER,
        valid: true,
        lastUpdatedDate: '2026-09-23T00:00:00.000Z',
        settings: {
            text: '{{trigger.body}}',
            question: 'Which team?',
            branches: [
                { branchType: BranchExecutionType.CONDITION, branchName: 'Billing', description: 'Payments' },
                { branchType: BranchExecutionType.FALLBACK, branchName: 'Otherwise', description: 'Anything else' },
            ],
        },
        children: [null, null],
    }
    const trigger: EmptyTrigger = {
        name: 'trigger',
        displayName: 'Trigger',
        type: FlowTriggerType.EMPTY,
        valid: false,
        lastUpdatedDate: '2026-09-23T00:00:00.000Z',
        settings: {},
        nextAction: aiRouter,
    }

    it('resolves an AI router as a branched step', () => {
        const resolved = mcpUtils.resolveRouterStep({ stepName: 'ai_router', trigger })
        expect(resolved.routerStep?.name).toBe('ai_router')
    })

    it('names both router kinds and lists the AI router when the step is not one', () => {
        const resolved = mcpUtils.resolveRouterStep({ stepName: 'trigger', trigger })
        const text = resolved.error?.content[0]
        expect(text).toMatchObject({ type: 'text' })
        expect(text && 'text' in text ? text.text : '').toContain('ROUTER or AI_ROUTER')
        expect(text && 'text' in text ? text.text : '').toContain('ai_router')
    })
})

describe('mcpUtils.syncContainerExecutionTypes', () => {
    const props = {
        assetIds: arrayProp({ displayName: 'Asset Ids', required: true }),
        headers: objectProp({ displayName: 'Headers', required: false }),
        body: { type: PropertyType.JSON, displayName: 'Body', required: false },
        rows: { type: PropertyType.ARRAY, displayName: 'Rows', required: false, properties: { name: shortText('Name') } },
        note: shortText('Note'),
    }

    it('marks a list, object or JSON field holding one whole reference as dynamic', () => {
        const settings = mcpUtils.syncContainerExecutionTypes({
            props,
            input: { assetIds: '{{step_3.output.assetIds}}', headers: ' {{trigger.headers}} ', body: '{{ step_1.body }}', note: '{{trigger.note}}' },
            propertySettings: {},
        })
        expect(settings).toEqual({
            assetIds: { type: PropertyExecutionType.DYNAMIC },
            headers: { type: PropertyExecutionType.DYNAMIC },
            body: { type: PropertyExecutionType.DYNAMIC },
        })
    })

    it('leaves a value that mixes a reference with other text, or holds two references, as it was', () => {
        const settings = mcpUtils.syncContainerExecutionTypes({
            props,
            input: { assetIds: '[{{step_1.a}}]', headers: '{{step_1.a}}{{step_1.b}}' },
            propertySettings: {},
        })
        expect(settings).toEqual({})
    })

    it('puts a real array or object back to manual and keeps the stored schema', () => {
        const settings = mcpUtils.syncContainerExecutionTypes({
            props,
            input: { assetIds: ['a', 'b'], headers: { a: '1' } },
            propertySettings: {
                assetIds: { type: PropertyExecutionType.DYNAMIC, schema: { kept: true } },
                headers: { type: PropertyExecutionType.DYNAMIC },
            },
        })
        expect(settings).toEqual({
            assetIds: { type: PropertyExecutionType.MANUAL, schema: { kept: true } },
            headers: { type: PropertyExecutionType.MANUAL },
        })
    })

    it('leaves a list of fields alone, including one with an empty field list, where dynamic means inline item mode', () => {
        const settings = mcpUtils.syncContainerExecutionTypes({
            props: { ...props, emptyRows: { type: PropertyType.ARRAY, displayName: 'Empty Rows', required: false, properties: {} } },
            input: { rows: '{{step_1.rows}}', emptyRows: '{{step_1.rows}}' },
            propertySettings: {},
        })
        expect(settings).toEqual({})
    })

    it('marks a list field inside a dynamic field, keyed by its own name as the builder reads it', () => {
        const rowDataSchema = {
            tags: { type: PropertyType.ARRAY, displayName: 'Tags', required: false },
            meta: { type: PropertyType.JSON, displayName: 'Meta', required: false },
            name: { type: PropertyType.SHORT_TEXT, displayName: 'Name', required: false },
        }
        const settings = mcpUtils.syncContainerExecutionTypes({
            props: { row_data: { type: PropertyType.DYNAMIC, displayName: 'Row Data', required: true, refreshers: [], props: async () => ({}) } },
            input: { row_data: { tags: '{{trigger.body.tags}}', meta: { a: 1 }, name: '{{trigger.body.name}}' } },
            propertySettings: { row_data: { type: PropertyExecutionType.MANUAL, schema: rowDataSchema }, meta: { type: PropertyExecutionType.DYNAMIC } },
        })
        expect(settings).toEqual({
            row_data: { type: PropertyExecutionType.MANUAL, schema: rowDataSchema },
            tags: { type: PropertyExecutionType.DYNAMIC },
            meta: { type: PropertyExecutionType.MANUAL },
        })
    })

    it('never lets a field inside a dynamic field overwrite the setting of a top-level field with the same name', () => {
        const updateDataSchema = { filter_values: { type: PropertyType.ARRAY, displayName: 'Filter Values', required: false } }
        const settings = mcpUtils.syncContainerExecutionTypes({
            props: {
                filter_values: arrayProp({ displayName: 'Filter Values', required: false }),
                update_data: { type: PropertyType.DYNAMIC, displayName: 'Update Data', required: true, refreshers: [], props: async () => ({}) },
            },
            input: { filter_values: '{{trigger.body.ids}}', update_data: { filter_values: ['a'] } },
            propertySettings: { filter_values: { type: PropertyExecutionType.DYNAMIC }, update_data: { type: PropertyExecutionType.MANUAL, schema: updateDataSchema } },
        })
        expect(settings.filter_values).toEqual({ type: PropertyExecutionType.DYNAMIC })
    })

    it('lets a field inside a dynamic field set the shared setting when the top-level field with the same name does not need one', () => {
        const updateDataSchema = { filter_value: { type: PropertyType.ARRAY, displayName: 'Filter Value', required: false } }
        const settings = mcpUtils.syncContainerExecutionTypes({
            props: {
                filter_value: shortText('Filter Value'),
                update_data: { type: PropertyType.DYNAMIC, displayName: 'Update Data', required: true, refreshers: [], props: async () => ({}) },
            },
            input: { filter_value: 'abc', update_data: { filter_value: '{{trigger.body.tags}}' } },
            propertySettings: { update_data: { type: PropertyExecutionType.MANUAL, schema: updateDataSchema } },
        })
        expect(settings.filter_value).toEqual({ type: PropertyExecutionType.DYNAMIC })
    })

    it('syncs a field inside a dynamic field named like an inherited object key', () => {
        const rowDataSchema = { constructor: { type: PropertyType.ARRAY, displayName: 'Constructor', required: false } }
        const settings = mcpUtils.syncContainerExecutionTypes({
            props: { row_data: { type: PropertyType.DYNAMIC, displayName: 'Row Data', required: true, refreshers: [], props: async () => ({}) } },
            input: { row_data: { constructor: '{{trigger.body.tags}}' } },
            propertySettings: { row_data: { type: PropertyExecutionType.MANUAL, schema: rowDataSchema } },
        })
        expect(settings.constructor).toEqual({ type: PropertyExecutionType.DYNAMIC })
    })

    it('skips a dynamic field whose schema has not been resolved', () => {
        const settings = mcpUtils.syncContainerExecutionTypes({
            props: { row_data: { type: PropertyType.DYNAMIC, displayName: 'Row Data', required: true, refreshers: [], props: async () => ({}) } },
            input: { row_data: { tags: '{{trigger.body.tags}}' } },
            propertySettings: {},
        })
        expect(settings).toEqual({})
    })
})

describe('mcpUtils.normalizeFormulaText — double braces around a formula', () => {
    it('turns ap-formula-v1::{{fn(...)}}::ap-formula-v1 into single braces and keeps the references inside', () => {
        const fixed = mcpUtils.normalizeFormulaText('ap-formula-v1::{{formatDate(addDays(now(); -7); "YYYY-MM-DD")}}::ap-formula-v1')

        expect(fixed).toBe('ap-formula-v1::{formatDate(addDays(now(); -7); "YYYY-MM-DD")}::ap-formula-v1')
    })

    it('fixes double braces in router conditions too', () => {
        const trigger: EmptyTrigger = { name: 'trigger', displayName: 'Trigger', type: FlowTriggerType.EMPTY, valid: false, lastUpdatedDate: '2026-10-11T00:00:00.000Z', settings: {} }
        const conditions = [[{ firstValue: 'ap-formula-v1::{{count(1; 2)}}::ap-formula-v1' }]]

        const rewritten = mcpUtils.rewriteAllReferences({ conditions, trigger })

        expect(rewritten.conditions).toEqual([[{ firstValue: 'ap-formula-v1::{count(1; 2)}::ap-formula-v1' }]])
    })

    it('leaves a correct formula and a plain reference untouched', () => {
        const correct = 'ap-formula-v1::{count({{step_1[\'output\'].rows}})}::ap-formula-v1 and {{step_1[\'output\'].id}}'

        expect(mcpUtils.normalizeFormulaText(correct)).toBe(correct)
    })
})

describe('mcpUtils.normalizeAuth', () => {
    it('unwraps the connection template the research tools hand out', () => {
        expect(mcpUtils.normalizeAuth('{{connections[\'conn_test_id\']}}')).toBe('conn_test_id')
    })

    it('leaves a plain externalId and undefined alone', () => {
        expect(mcpUtils.normalizeAuth('conn_test_id')).toBe('conn_test_id')
        expect(mcpUtils.normalizeAuth(undefined)).toBeUndefined()
    })

    it('still lets validateAuth reject anything that is not a clean id', () => {
        const garbage = mcpUtils.normalizeAuth('{{trigger[\'output\'].auth}}')
        expect(mcpUtils.validateAuth(garbage)).not.toBeNull()
    })
})

describe('mcpUtils required props with a defaultValue', () => {
    const props = {
        major_dimension: { type: PropertyType.STATIC_DROPDOWN, displayName: 'Major Dimension', required: true, defaultValue: 'ROWS', options: { options: [{ label: 'Rows', value: 'ROWS' }, { label: 'Columns', value: 'COLUMNS' }] } },
        include_header: { type: PropertyType.CHECKBOX, displayName: 'Include Header', required: true, defaultValue: true },
        range: { type: PropertyType.SHORT_TEXT, displayName: 'Range', required: true },
    }

    it('does not report an omitted required prop with a default as missing', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({ props, input: { range: 'A1:B2' }, pieceAuth: undefined, requireAuth: false, componentType: 'action' })
        expect(diagnosis.missing).toEqual([])
    })

    it('still reports an omitted required prop without a default as missing', () => {
        const diagnosis = mcpUtils.diagnosePieceProps({ props, input: {}, pieceAuth: undefined, requireAuth: false, componentType: 'action' })
        expect(diagnosis.missing).toHaveLength(1)
        expect(diagnosis.missing[0]).toContain('range')
    })

    it('fills the default for an omitted required prop and never overwrites a provided value', () => {
        const filled = mcpUtils.fillRequiredDefaults({ props, input: { range: 'A1:B2', include_header: false } })
        expect(filled).toEqual({ range: 'A1:B2', major_dimension: 'ROWS', include_header: false })
    })
})
