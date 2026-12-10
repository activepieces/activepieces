import { describe, expect, it } from 'vitest'
import { toolResultView } from '../src/tool-result-view'

const records = Array.from({ length: 50 }, (_, index) => ({ id: `r${index}`, name: `Lead ${index}`, properties: { email: `lead${index}@acme.co`, notes: 'x'.repeat(500) } }))
const mcpEnvelope = (text: string) => ({ content: [{ type: 'text', text }], structuredContent: { big: 'y'.repeat(100_000) } })

describe('toolResultView', () => {
    it('measures only the text the model sees, not structuredContent', () => {
        expect(toolResultView.modelVisibleBytes(mcpEnvelope('hello'))).toBe(5)
    })

    it('reads a page of items at a JSON path with picked fields', () => {
        const text = toolResultView.read({ stored: mcpEnvelope(JSON.stringify({ records })), fileId: 'f1', path: 'records', fields: ['id', 'properties.email'], offset: 10, limit: 2 })

        expect(text).toContain('Items 11–12 of 50 at "records"')
        expect(text).toContain('{"id":"r10","properties.email":"lead10@acme.co"}')
        expect(text).not.toContain('notes')
        expect(text).toContain('"offset":12')
    })

    it('finds items by search and reads into nested arrays', () => {
        expect(toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', search: 'lead42@', fields: ['id'] })).toContain('"r42"')
        expect(toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records[3].properties.email' })).toContain('lead3@acme.co')
    })

    it('reads a literal dotted key before splitting the path', () => {
        const text = toolResultView.read({ stored: { 'customer.email': 'ada@acme.co', customer: { email: 'nested@acme.co' } }, fileId: 'f1', fields: ['customer.email'] })

        expect(text).toContain('"customer.email":"ada@acme.co"')
        expect(text).not.toContain('nested@acme.co')
        expect(toolResultView.read({ stored: { rows: [{ 'a.b': 1 }] }, fileId: 'f1', path: 'rows[0].a.b' })).toContain('1')
    })

    it('reports requested fields that resolve to nothing', () => {
        const text = toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', fields: ['id', 'emial'], limit: 2 })

        expect(text).toContain('{"id":"r0"}')
        expect(text).toContain('Fields not found: emial. Keys: id, name, properties.')
        expect(toolResultView.read({ stored: { id: 'x' }, fileId: 'f1', fields: ['id', 'nope'] })).toContain('Fields not found: nope. Keys: id.')
    })

    it('names the top-level keys when the path is wrong', () => {
        expect(toolResultView.read({ stored: { records }, fileId: 'f1', path: 'rows' })).toContain('Top-level keys: records')
    })

    it('pages and searches a long text result by lines', () => {
        const text = Array.from({ length: 1000 }, (_, index) => `line ${index}`).join('\n')

        expect(toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', offset: 500, limit: 3 })).toContain('Lines 501–503 of 1000:\nline 500\nline 501\nline 502')
        expect(toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', search: 'line 777' })).toContain('778: line 777')
    })

    it('falls back to the shape when one item is too big to show whole', () => {
        const text = toolResultView.read({ stored: { records: [{ id: 'r1', notes: 'x'.repeat(60_000) }] }, fileId: 'f1', path: 'records' })

        expect(text).toContain('(shortened;')
        expect(text).toContain('chars omitted]')
    })

    it('shows fewer items when a page is too big, and continues from the last item shown', () => {
        const text = toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', limit: 200 })

        expect(text).not.toContain('(shortened;')
        const shown = Number(/Items 1–(\d+) of 50/.exec(text)?.[1])
        expect(shown).toBeLessThan(50)
        expect(text).toContain(`"offset":${shown}`)
    })

    it('pages through text search matches instead of repeating the first ones', () => {
        const text = Array.from({ length: 50 }, (_, index) => `row ${index} match`).join('\n')
        const first = toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', search: 'match', limit: 10 })
        const second = toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', search: 'match', offset: 10, limit: 10 })

        expect(first).toContain('"search":"match","offset":10')
        expect(second).toContain('11: row 10 match')
        expect(second).not.toContain('1: row 0 match')
    })

    it('keeps search and fields in the next-page call', () => {
        const text = toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', search: 'lead', fields: ['id'], limit: 2 })

        expect(text).toContain('"fields":["id"],"search":"lead","offset":2,"limit":2')
    })

    it('pages through a long text line and a long string value instead of clipping them', () => {
        const long = 'a'.repeat(5000) + 'TAIL'
        expect(toolResultView.read({ stored: mcpEnvelope(long), fileId: 'f1', search: 'TAIL' })).toContain('TAIL')
        const body = 'b'.repeat(30_000) + 'END'
        const first = toolResultView.read({ stored: { email: { body } }, fileId: 'f1', path: 'email.body' })
        expect(first).toContain('Lines 1–')
        expect(first).toContain('"path":"email.body"')
        expect(toolResultView.read({ stored: { email: { body } }, fileId: 'f1', path: 'email.body', offset: 15 })).toContain('END')
        const lines = Array.from({ length: 50 }, (_, index) => `line ${index}`).join('\n')
        expect(toolResultView.read({ stored: { body: lines }, fileId: 'f1', path: 'body', limit: 1 })).toContain('Lines 1–1 of 50')
    })

    it('keeps the text after an embedded JSON block readable', () => {
        const text = `✅ Schemas\n${JSON.stringify({ a: 1 })}\n---\nsecond schema here`
        expect(toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', search: 'second schema' })).toContain('second schema here')
    })

    it('stays inside the read budget for a very wide object', () => {
        const wide = Object.fromEntries(Array.from({ length: 5000 }, (_, index) => [`key_${index}`, 'v'.repeat(50)]))
        expect(Buffer.byteLength(toolResultView.read({ stored: wide, fileId: 'f1' }), 'utf8')).toBeLessThan(26 * 1024)
    })

    it('reads a text result by path through its structuredContent', () => {
        const pieces = Array.from({ length: 7 }, (_, index) => ({ name: `piece-${index}`, actions: Array.from({ length: 60 }, (__, action) => ({ name: `a${action}` })) }))
        const stored = { content: [{ type: 'text', text: `✅ Researched 7 piece(s)\n${JSON.stringify(pieces)}\n📤 Output fields: id` }], structuredContent: { pieces } }

        expect(toolResultView.read({ stored, fileId: 'f2', path: 'pieces[2].actions', fields: ['name'], limit: 3 })).toContain('Items 1–3 of 60 at "pieces[2].actions":\n[{"name":"a0"},{"name":"a1"},{"name":"a2"}]')
        expect(toolResultView.read({ stored, fileId: 'f2', search: 'Output fields' })).toContain('📤 Output fields: id')
    })

    it('keeps only items whose fields equal the where values, dotted paths included', () => {
        const stored = { rows: [{ id: 1, status: 'open', owner: { id: 7 } }, { id: 2, status: 'closed', owner: { id: 7 } }, { id: 3, status: 'open', owner: { id: 8 } }] }

        const open = toolResultView.read({ stored, fileId: 'f1', path: 'rows', where: { status: 'open' }, fields: ['id'] })
        expect(open).toContain('2 items match {"status":"open"} at "rows". Showing 1–2:\n[{"id":1},{"id":3}]')
        expect(toolResultView.read({ stored, fileId: 'f1', path: 'rows', where: { 'owner.id': 7, status: 'open' }, fields: ['id'] })).toContain('[{"id":1}]')
    })

    it('combines where with search and keeps both in the next-page call', () => {
        const text = toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', where: { 'properties.notes': 'x'.repeat(500) }, search: 'lead1', fields: ['id'], limit: 2 })

        expect(text.startsWith('11 items match {"properties.notes":"')).toBe(true)
        expect(text).toContain('and "lead1" at "records". Showing 1–2:')
        expect(text).toContain('"where":{"properties.notes":"')
        expect(text).toContain('"search":"lead1","offset":2,"limit":2')
    })

    it('says how many there are when the offset is past the end', () => {
        expect(toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', offset: 50 })).toBe('No items at offset 50; there are 50.')
        const lines = Array.from({ length: 5 }, (_, index) => `line ${index}`).join('\n')
        expect(toolResultView.read({ stored: mcpEnvelope(lines), fileId: 'f1', offset: 9 })).toBe('No items at offset 9; there are 5.')
    })

    it('says search, where and offset need a list and names the lists when the value is an object', () => {
        const stored = { results: [{ id: 1, status: 'open' }], paging: { next: 'abc' }, tags: ['a', 'b'] }

        expect(toolResultView.read({ stored, fileId: 'f1', search: 'open' })).toBe('search, where and offset filter a list or text, but the value at the root is an object. Lists in it: "results" (1 items), "tags" (2 items). Pass one as path.')
        expect(toolResultView.read({ stored: { body: stored }, fileId: 'f1', path: 'body', where: { status: 'open' } })).toContain('Lists in it: "body.results" (1 items), "body.tags" (2 items).')
        expect(toolResultView.read({ stored, fileId: 'f1', path: 'paging', offset: 3 })).toBe('search, where and offset filter a list or text, but the value at "paging" is an object. Top-level keys: next. Read it without them.')
        expect(toolResultView.read({ stored, fileId: 'f1', path: 'paging' })).toContain('Value at "paging":')
    })

    it('keeps a text page, its header and its More footer inside the read budget', () => {
        const text = Array.from({ length: 2000 }, (_, index) => `row ${index} ${'z'.repeat(120)}`).join('\n')
        const page = toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', limit: 500 })
        const matches = toolResultView.read({ stored: mcpEnvelope(text), fileId: 'f1', search: 'row', limit: 500 })

        for (const read of [page, matches]) {
            expect(read).toContain(' left — next call: ap_read_result(')
            expect(Buffer.byteLength(read, 'utf8')).toBeLessThanOrEqual(24 * 1024)
            expect(Buffer.byteLength(read, 'utf8')).toBeGreaterThan(23 * 1024)
        }
    })

    it('answers an empty where with guidance naming the first item\'s keys and no items', () => {
        const text = toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', where: {}, fields: ['id'], limit: 2 })

        expect(text).toBe('where is empty, so nothing was filtered. Put a field and value in it, e.g. {"where":{"id":"r0"}}, or leave where out and use search or offset. Keys: id, name, properties.')
    })

    it('keeps empty-where guidance small when item keys are huge', () => {
        const hugeKey = 'k'.repeat(25_000)
        const text = toolResultView.read({ stored: { records: [{ [hugeKey]: 1, id: 'r0' }] }, fileId: 'f1', path: 'records', where: {}, limit: 2 })

        expect(text.length).toBeLessThan(1_000)
        expect(text).not.toContain(hugeKey)
    })

    it('leads a search header with the match count', () => {
        const text = toolResultView.read({ stored: { records }, fileId: 'f1', path: 'records', search: 'lead1', fields: ['id'], limit: 2 })

        expect(text.startsWith('11 items match "lead1" at "records". Showing 1–2:\n[{"id":"r1"},{"id":"r10"}]')).toBe(true)
        expect(text).toContain('[More: 9 left — next call: ap_read_result(')
    })

    it('reads a JSON string leaf as the list it holds', () => {
        const rows = [{ id: 1, tag: 'a' }, { id: 2, tag: 'b' }, { id: 3, tag: 'a' }]
        const stored = { response: { body: JSON.stringify(rows) } }

        expect(toolResultView.read({ stored, fileId: 'f1', path: 'response.body', where: { tag: 'a' }, fields: ['id'] })).toContain('2 items match {"tag":"a"} at "response.body". Showing 1–2:\n[{"id":1},{"id":3}]')
        expect(toolResultView.read({ stored, fileId: 'f1', path: 'response.body[1].tag' })).toContain('b')
    })
})
