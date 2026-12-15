import http from 'node:http'
import { isNil } from '@activepieces/pieces-framework'
import { createMockActionContext } from '../../../framework/src/lib/test'
import { airtableCleanRecordAction } from '../src/lib/actions/clean-record'
import { airtableCreateRecordAction } from '../src/lib/actions/create-record'
import { airtableFindTableByIdAction } from '../src/lib/actions/find-table-by-id'
import { airtableAddCommentToRecordAction } from '../src/lib/actions/add-comment-to-record'
import { airtableDeleteRecordAction } from '../src/lib/actions/delete-record'
import { airtableGetRecordByIdAction } from '../src/lib/actions/find-record-by-id'
import { airtableUpdateRecordAction } from '../src/lib/actions/update-record'
import { airtableUploadFileToColumnAction } from '../src/lib/actions/upload-file-to-column'
import { AirtableTableLookupError, airtableCommon } from '../src/lib/common'
import { airtableUpdatedRecordTrigger } from '../src/lib/trigger/update-record.trigger'
import { memoryStore, portOf } from './support/fake-airtable'
import { auth, newRecordContext, newRecordTrigger, propertyContext, updatedRecordContext } from './support/context'

const keptTable = {
    id: 'tblKEPT',
    name: 'Kept',
    primaryFieldId: 'fldName',
    fields: [
        { id: 'fldName', name: 'Name', type: 'singleLineText' },
        { id: 'fldMod', name: 'Last Modified', type: 'lastModifiedTime' },
    ],
    views: [{ id: 'viwGrid', name: 'Grid', type: 'grid' }],
}

const metaStatusByBase: Record<string, number> = {
    appOK: 200,
    appDENIED: 403,
    appGONE: 404,
    appBROKEN: 500,
    appNOSCHEMA: 403,
    appREVOKED: 401,
    appRECGONE: 200,
}

const metaCallsByBase = new Map<string, number>()

function vendorResponse(url: string): { status: number, body: unknown } {
    const meta = /\/v0\/meta\/bases\/([^/]+)\/tables/.exec(url)
    if (meta) {
        const base = meta[1]
        const calls = (metaCallsByBase.get(base) ?? 0) + 1
        metaCallsByBase.set(base, calls)
        if (base === 'appTHROTTLED') {
            return { status: 429, body: { errors: [{ error: 'RATE_LIMITED' }] } }
        }
        if (base === 'appBUSY') {
            return calls === 1 ? { status: 429, body: { errors: [{ error: 'RATE_LIMITED' }] } } : { status: 200, body: { tables: [keptTable] } }
        }
        const status = metaStatusByBase[base] ?? 404
        return status === 200 ? { status, body: { tables: [keptTable] } } : { status, body: VENDOR_ERROR }
    }
    const records = /\/v0\/(app[^/]+)\/([^/?]+)(\/[^?]*)?/.exec(url)
    if (records) {
        const [, base, table, rest] = records
        if (base === 'appREVOKED') {
            return { status: 401, body: { error: { type: 'AUTHENTICATION_REQUIRED', message: 'Authentication required' } } }
        }
        if (base === 'appRECGONE' && table === 'tblKEPT') {
            return { status: 404, body: { error: { type: 'NOT_FOUND', message: 'Could not find record recX' } } }
        }
        const tableExists = table === 'tblKEPT' && (base === 'appOK' || base === 'appNOSCHEMA' || base === 'appBUSY' || base === 'appTHROTTLED')
        if (!tableExists) {
            return { status: 403, body: { error: { type: 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND', message: 'Invalid permissions' } } }
        }
        if (isNil(rest)) {
            return { status: 200, body: { records: [] } }
        }
        if (rest.endsWith('/comments')) {
            return { status: 200, body: { id: 'comX', text: 'hi' } }
        }
        return { status: 200, body: { id: 'recX', createdTime: '2026-01-01T00:00:00.000Z', fields: {}, deleted: true } }
    }
    return { status: 500, body: VENDOR_ERROR }
}

const VENDOR_ERROR = { error: { type: 'VENDOR_SECRET_DETAIL', message: 'vendor body text' } }

const vendorCalls: string[] = []

let sdkServer: http.Server

beforeAll(async () => {
    sdkServer = http.createServer((req, res) => {
        const url = `https://api.airtable.com${req.url ?? '/'}`
        vendorCalls.push(url)
        const { status, body } = vendorResponse(url)
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(JSON.stringify(body))
    })
    await new Promise<void>((resolve) => sdkServer.listen(0, '127.0.0.1', () => resolve()))
    process.env.AIRTABLE_ENDPOINT_URL = `http://127.0.0.1:${portOf({ server: sdkServer })}`
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: Parameters<typeof fetch>[0]) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        vendorCalls.push(url)
        const { status, body } = vendorResponse(url)
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    })
})

beforeEach(() => {
    vendorCalls.length = 0
    metaCallsByBase.clear()
})

afterAll(async () => {
    vi.restoreAllMocks()
    sdkServer.closeAllConnections()
    await new Promise<void>((resolve) => sdkServer.close(() => resolve()))
})

const actionRuns: { name: string, recordFirst?: boolean, run: (base: string, tableId: string) => Promise<unknown> }[] = [
    {
        name: 'Find Table by ID',
        run: (base, tableId) => airtableFindTableByIdAction.run({
            ...createMockActionContext<typeof airtableFindTableByIdAction.props>({ propsValue: { base, tableId } }),
            auth,
        }),
    },
    {
        name: 'Create Record',
        run: (base, tableId) => airtableCreateRecordAction.run({
            ...createMockActionContext<typeof airtableCreateRecordAction.props>({ propsValue: { base, tableId, fields: { fldName: 'x' } } }),
            auth,
        }),
    },
    {
        name: 'Update Record',
        run: (base, tableId) => airtableUpdateRecordAction.run({
            ...createMockActionContext<typeof airtableUpdateRecordAction.props>({ propsValue: { base, tableId, recordId: 'recX', fields: { fldName: 'x' } } }),
            auth,
        }),
    },
    {
        name: 'Clean Record',
        run: (base, tableId) => airtableCleanRecordAction.run({
            ...createMockActionContext<typeof airtableCleanRecordAction.props>({ propsValue: { base, tableId, recordId: 'recX', fields: { fldName: '' } } }),
            auth,
        }),
    },
    {
        name: 'Get Record by ID',
        recordFirst: true,
        run: (base, tableId) => airtableGetRecordByIdAction.run({
            ...createMockActionContext<typeof airtableGetRecordByIdAction.props>({ propsValue: { base, tableId, recordId: 'recX' } }),
            auth,
        }),
    },
    {
        name: 'Delete Record',
        recordFirst: true,
        run: (base, tableId) => airtableDeleteRecordAction.run({
            ...createMockActionContext<typeof airtableDeleteRecordAction.props>({ propsValue: { base, tableId, recordId: 'recX' } }),
            auth,
        }),
    },
    {
        name: 'Add Comment to Record',
        recordFirst: true,
        run: (base, tableId) => airtableAddCommentToRecordAction.run({
            ...createMockActionContext<typeof airtableAddCommentToRecordAction.props>({ propsValue: { base, tableId, recordId: 'recX', text: 'hi' } }),
            auth,
        }),
    },
    {
        name: 'New Record trigger test',
        recordFirst: true,
        run: (base, tableId) => newRecordTrigger.test(newRecordContext({ store: memoryStore().store, propsValue: { base, tableId, viewId: undefined } })),
    },
    {
        name: 'New Record trigger enable',
        recordFirst: true,
        run: (base, tableId) => newRecordTrigger.onEnable(newRecordContext({ store: memoryStore().store, propsValue: { base, tableId, viewId: undefined } })),
    },
    {
        name: 'New Record trigger run',
        recordFirst: true,
        run: (base, tableId) => newRecordTrigger.run(newRecordContext({ store: memoryStore().store, propsValue: { base, tableId, viewId: undefined } })),
    },
]

const dropdowns: { name: string, load: (base: string, tableId: string) => Promise<{ disabled?: boolean, placeholder?: string }> }[] = [
    { name: 'Trigger Field', load: (base, tableId) => airtableUpdatedRecordTrigger.props.sortFields.options({ auth, base, tableId }, propertyContext()) },
    { name: 'View', load: (base, tableId) => airtableCommon.views.options({ auth, base, tableId }, propertyContext()) },
    { name: 'Search Field', load: (base, tableId) => airtableCommon.fieldNames.options({ auth, base, tableId }, propertyContext()) },
    { name: 'Record', load: (base, tableId) => airtableCommon.recordIdDropdown.options({ auth, base, tableId }, propertyContext()) },
    { name: 'Attachment Column', load: (base, tableId) => airtableUploadFileToColumnAction.props.attachment_column.options({ auth, base, tableId }, propertyContext()) },
]

describe('PIE-1101 actions on a table that cannot be looked up', () => {
    it.each(actionRuns)('$name fails with a piece-written "not found" error for a deleted table', async ({ run }) => {
        const error = await run('appOK', 'tblGONE').catch((e: unknown) => e)
        expect(error).toBeInstanceOf(Error)
        expect(error).not.toBeInstanceOf(TypeError)
        expect(String(error)).toContain('Table tblGONE not found in base appOK')
        expect(String(error)).toMatch(/deleted/)
    })

    it.each(actionRuns)('$name reports a piece-written error on a 403 that keeps Airtable\'s reason', async ({ run, recordFirst }) => {
        const error = await run('appDENIED', 'tblKEPT').catch((e: unknown) => e)
        expect(String(error)).toMatch(recordFirst ? /refused to .* \(403 [A-Z_]+: [^)]+\).*base appDENIED/ : /denied access to the tables of base appDENIED/)
        expect(String(error)).not.toMatch(/VENDOR_SECRET_DETAIL|test-token|Bearer/)
        expect(error).not.toHaveProperty('body')
        expect(error).not.toHaveProperty('status')
    })

    it.each(actionRuns)('$name tells a revoked token (401) apart from missing scopes', async ({ run }) => {
        const error = await run('appREVOKED', 'tblKEPT').catch((e: unknown) => e)
        expect(String(error)).toMatch(/reconnect the Airtable connection/)
        expect(String(error)).not.toMatch(/scope/)
    })

    it.each(actionRuns.filter(({ recordFirst }) => recordFirst))('$name on a 401 includes Airtable\'s reason', async ({ run }) => {
        const error = await run('appREVOKED', 'tblKEPT').catch((e: unknown) => e)
        expect(String(error)).toMatch(/\(401 AUTHENTICATION_REQUIRED: [^)]+\)/)
    })

    it('Get Record by ID on a missing record keeps Airtable\'s 404 reason', async () => {
        const error = await airtableGetRecordByIdAction.run({
            ...createMockActionContext<typeof airtableGetRecordByIdAction.props>({ propsValue: { base: 'appRECGONE', tableId: 'tblKEPT', recordId: 'recX' } }),
            auth,
        }).catch((e: unknown) => e)
        expect(String(error)).toMatch(/Airtable could not get the record \(404 NOT_FOUND: Could not find record recX\)\. Check/)
    })

    it.each(actionRuns.filter(({ recordFirst }) => recordFirst))('$name works on an existing table with a token that has no schema scope, without a metadata call', async ({ run }) => {
        await expect(run('appNOSCHEMA', 'tblKEPT')).resolves.not.toThrow()
        expect(vendorCalls.some((url) => url.includes('/v0/meta/'))).toBe(false)
    })

    it('a 429 on the metadata call is retried', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout'] })
        try {
            const pending = airtableFindTableByIdAction.run({
                ...createMockActionContext<typeof airtableFindTableByIdAction.props>({ propsValue: { base: 'appBUSY', tableId: 'tblKEPT' } }),
                auth,
            })
            await vi.advanceTimersByTimeAsync(31_000)
            const table = await pending
            expect(table.id).toBe('tblKEPT')
            expect(metaCallsByBase.get('appBUSY')).toBe(2)
        }
        finally {
            vi.useRealTimers()
        }
    })

    it('a deleted base gives a base-not-found error', async () => {
        const error = await airtableFindTableByIdAction.run({
            ...createMockActionContext<typeof airtableFindTableByIdAction.props>({ propsValue: { base: 'appGONE', tableId: 'tblKEPT' } }),
            auth,
        }).catch((e: unknown) => e)
        expect(String(error)).toMatch(/Base appGONE not found/)
    })

    it('other vendor failures name the status, not the vendor body', async () => {
        const error = await airtableFindTableByIdAction.run({
            ...createMockActionContext<typeof airtableFindTableByIdAction.props>({ propsValue: { base: 'appBROKEN', tableId: 'tblKEPT' } }),
            auth,
        }).catch((e: unknown) => e)
        expect(String(error)).toMatch(/status 500/)
        expect(String(error)).not.toMatch(/VENDOR_SECRET_DETAIL/)
    })

    it('Find Table by ID still returns an existing table', async () => {
        const table = await airtableFindTableByIdAction.run({
            ...createMockActionContext<typeof airtableFindTableByIdAction.props>({ propsValue: { base: 'appOK', tableId: 'tblKEPT' } }),
            auth,
        })
        expect(table.id).toBe('tblKEPT')
    })
})

describe('PIE-1101 dropdown placeholders tell the causes apart', () => {
    it.each(dropdowns)('$name: deleted table → not found', async ({ load }) => {
        const state = await load('appOK', 'tblGONE')
        expect(state.disabled).toBe(true)
        expect(state.placeholder).toMatch(/Table not found in this base/)
        expect(state.placeholder).not.toMatch(/scopes/)
    })

    it.each(dropdowns)('$name: 403 → access denied', async ({ load }) => {
        const state = await load('appDENIED', 'tblKEPT')
        expect(state.disabled).toBe(true)
        expect(state.placeholder).toMatch(/Access denied/)
    })

    it.each(dropdowns)('$name: 401 → reconnect, not scopes', async ({ load }) => {
        const state = await load('appREVOKED', 'tblKEPT')
        expect(state.disabled).toBe(true)
        expect(state.placeholder).toMatch(/reconnect the Airtable connection/)
        expect(state.placeholder).not.toMatch(/scope/)
    })

    it.each(dropdowns)('$name: 500 → generic could not load', async ({ load }) => {
        const state = await load('appBROKEN', 'tblKEPT')
        expect(state.placeholder).toMatch(/Could not load from Airtable/)
    })

    it('Table dropdown: 403 → access denied, 404 → not found', async () => {
        const denied = await airtableCommon.tableId.options({ auth, base: 'appDENIED' }, propertyContext())
        expect(denied.placeholder).toMatch(/Access denied/)
        const gone = await airtableCommon.tableId.options({ auth, base: 'appGONE' }, propertyContext())
        expect(gone.placeholder).toMatch(/Not found/)
        const revoked = await airtableCommon.tableId.options({ auth, base: 'appREVOKED' }, propertyContext())
        expect(revoked.placeholder).toMatch(/reconnect the Airtable connection/)
    })
})

describe('PIE-1101 New or Updated Record on a deleted table', () => {
    it('test run fails with the not-found error', async () => {
        const ctx = updatedRecordContext({
            store: memoryStore().store,
            propsValue: { base: 'appOK', tableId: 'tblGONE', sortFields: 'Last Modified', viewId: undefined },
        })
        await expect(airtableUpdatedRecordTrigger.test(ctx)).rejects.toThrow(/Table tblGONE not found in base appOK/)
    })
})

describe('PIE-1101 Fields dynamic props rethrow lookup errors so the builder keeps saved values', () => {
    it.each([
        { base: 'appOK', tableId: 'tblGONE', expected: /Table tblGONE not found in base appOK/ },
        { base: 'appDENIED', tableId: 'tblKEPT', expected: /denied access to the tables of base appDENIED/ },
        { base: 'appBUSY', tableId: 'tblKEPT', expected: /status 429/ },
        { base: 'appBROKEN', tableId: 'tblKEPT', expected: /status 500/ },
    ])('$base/$tableId rejects with the piece error', async ({ base, tableId, expected }) => {
        const error = await airtableCommon.fields.props({ auth, base, tableId }, propertyContext()).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(AirtableTableLookupError)
        expect(String(error)).toMatch(expected)
        expect(String(error)).not.toMatch(/VENDOR_SECRET_DETAIL/)
    })
})

describe('Trigger paths fail fast on a metadata 429 instead of sleeping', () => {
    it('New or Updated Record test does not retry the table lookup', async () => {
        const ctx = updatedRecordContext({
            store: memoryStore().store,
            propsValue: { base: 'appTHROTTLED', tableId: 'tblKEPT', sortFields: 'fldAAAAAAAAAAAAAA', viewId: undefined },
        })
        await expect(airtableUpdatedRecordTrigger.test(ctx)).rejects.toThrow(/Try again later/)
        expect(metaCallsByBase.get('appTHROTTLED')).toBe(1)
    })

    it('New or Updated Record enable and run do not retry the table lookup', async () => {
        const { store } = memoryStore()
        const propsValue = { base: 'appTHROTTLED', tableId: 'tblKEPT', sortFields: 'fldAAAAAAAAAAAAAA', viewId: undefined }
        await expect(airtableUpdatedRecordTrigger.onEnable(updatedRecordContext({ store, propsValue }))).rejects.toThrow(/Try again later/)
        await expect(airtableUpdatedRecordTrigger.run(updatedRecordContext({ store, propsValue }))).rejects.toThrow(/Try again later/)
        expect(metaCallsByBase.get('appTHROTTLED')).toBe(2)
    })

    it('the record-error explanation in trigger paths does not retry the table lookup', async () => {
        const recordError = { statusCode: 403, error: 'INVALID_PERMISSIONS', message: 'Invalid permissions' }
        const error = await airtableCommon.explainTableFailure({
            error: recordError,
            token: 'tok',
            baseId: 'appTHROTTLED',
            tableId: 'tblKEPT',
            action: 'list the records',
            rateLimitRetries: airtableCommon.triggerRateLimitRetries,
        }).catch((e: unknown) => e)
        expect(String(error)).toMatch(/refused to list the records \(403 INVALID_PERMISSIONS: Invalid permissions\)/)
        expect(metaCallsByBase.get('appTHROTTLED')).toBe(1)
    })

    it('metadata 429 names the rate limit', async () => {
        const error = await airtableCommon.fetchTable({ token: 'tok', baseId: 'appTHROTTLED', tableId: 'tblKEPT', rateLimitRetries: 0 }).catch((e: unknown) => e)
        expect(String(error)).toMatch(/rate limit reached .* \(status 429\)/)
    })
})
