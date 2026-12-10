import { createMockActionContext } from '../../../framework/src/lib/test'
import { airtable } from '../src/index'
import { airtableCreateRecordAction } from '../src/lib/actions/create-record'
import { airtableFindTableByIdAction } from '../src/lib/actions/find-table-by-id'
import { airtableUpdatedRecordTrigger } from '../src/lib/trigger/update-record.trigger'
import { auth, propertyContext } from './support/context'

const existingTable = {
    id: 'tblKEPT',
    name: 'Kept',
    primaryFieldId: 'fldName',
    fields: [
        { id: 'fldName', name: 'Name', type: 'singleLineText' },
        { id: 'fldMod', name: 'Last Modified', type: 'lastModifiedTime' },
    ],
    views: [{ id: 'viwGrid', name: 'Grid', type: 'grid' }],
}

const realFetch = globalThis.fetch
beforeAll(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
        if (url.startsWith('https://api.airtable.com/v0/meta/bases/appTEST/tables')) {
            return new Response(JSON.stringify({ tables: [existingTable] }), { status: 200, headers: { 'content-type': 'application/json' } })
        }
        return realFetch(input, init)
    })
})
afterAll(() => {
    vi.restoreAllMocks()
})

function findTable({ tableId }: { tableId: string }) {
    return airtableFindTableByIdAction.run({
        ...createMockActionContext<typeof airtableFindTableByIdAction.props>({ propsValue: { base: 'appTEST', tableId } }),
        auth,
    })
}

function triggerFieldDropdown({ tableId }: { tableId: string }) {
    return airtableUpdatedRecordTrigger.props.sortFields.options({ auth, base: 'appTEST', tableId }, propertyContext())
}

describe('PIE-1101 Airtable steps on a table id that is no longer in the base', () => {
    it('the piece registers the steps this test covers', () => {
        expect(Object.keys(airtable.actions())).toEqual(expect.arrayContaining([
            airtableFindTableByIdAction.name,
            airtableCreateRecordAction.name,
        ]))
        expect(Object.keys(airtable.triggers())).toContain(airtableUpdatedRecordTrigger.name)
    })

    it('control: an existing table resolves and its Last Modified Time field is offered', async () => {
        const table = await findTable({ tableId: 'tblKEPT' })
        expect(table.id).toBe('tblKEPT')
        const dd = await triggerFieldDropdown({ tableId: 'tblKEPT' })
        expect(dd.options.map((o) => o.value)).toEqual(['fldMod'])
    })

    it('Find Table by ID fails for a table that does not exist instead of succeeding with no output', async () => {
        await expect(findTable({ tableId: 'tblGONE' })).rejects.toThrow(/not found/i)
    })

    it('Create Record on a deleted table reports the missing table, not a TypeError', async () => {
        const error = await airtableCreateRecordAction.run({
            ...createMockActionContext<typeof airtableCreateRecordAction.props>({ propsValue: { base: 'appTEST', tableId: 'tblGONE', fields: { fldName: 'x' } } }),
            auth,
        }).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(Error)
        expect(error).not.toBeInstanceOf(TypeError)
        expect(String(error)).toMatch(/not found/i)
    })

    it('the Trigger Field dropdown points at the missing table, not at token scopes', async () => {
        const dd = await triggerFieldDropdown({ tableId: 'tblGONE' })
        expect(dd.disabled).toBe(true)
        expect(dd.placeholder ?? '').toMatch(/not found/i)
        expect(dd.placeholder ?? '').not.toMatch(/scopes/i)
    })
})
