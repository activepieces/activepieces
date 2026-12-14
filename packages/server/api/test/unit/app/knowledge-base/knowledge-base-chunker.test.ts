import { knowledgeBaseChunker } from '../../../../src/app/knowledge-base/knowledge-base-chunker'

vi.mock('../../../../src/app/helper/system/system', () => ({
    system: { getNumber: vi.fn().mockReturnValue(null) },
}))

const settings = { size: 100, overlap: 20 }

describe('knowledgeBaseChunker', () => {
    it('keeps short paragraphs together and never splits one that fits', () => {
        const text = ['First paragraph about invoices.', 'Second paragraph about payments.', 'x'.repeat(80)].join('\n\n')

        const chunks = knowledgeBaseChunker.chunkText({ text, settings })

        expect(chunks).toEqual(['First paragraph about invoices.\n\nSecond paragraph about payments.', 'x'.repeat(80)])
    })

    it('starts a new chunk at each markdown heading and repeats the heading on its later chunks', () => {
        const text = ['# Billing', 'a'.repeat(60), 'b'.repeat(60), '# Shipping', 'Ships from Berlin.'].join('\n\n')

        const chunks = knowledgeBaseChunker.chunkText({ text, settings })

        expect(chunks).toEqual([`# Billing\n\n${'a'.repeat(60)}`, `# Billing\n\n${'b'.repeat(60)}`, '# Shipping\n\nShips from Berlin.'])
    })

    it('splits a paragraph longer than the chunk size with overlap', () => {
        const text = Array.from({ length: 250 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('')

        const chunks = knowledgeBaseChunker.chunkText({ text, settings })

        expect(chunks.every((chunk) => chunk.length <= settings.size)).toBe(true)
        expect(chunks[1].slice(0, settings.overlap)).toBe(chunks[0].slice(-settings.overlap))
        expect(chunks.at(-1)?.endsWith(text.slice(-10))).toBe(true)
    })

    it('carries a short previous paragraph into the next chunk as overlap', () => {
        const text = ['c'.repeat(70), 'Short.', 'd'.repeat(80)].join('\n\n')

        const chunks = knowledgeBaseChunker.chunkText({ text, settings })

        expect(chunks).toEqual([`${'c'.repeat(70)}\n\nShort.`, `Short.\n\n${'d'.repeat(80)}`])
    })

    it('uses 2000 characters with 200 overlap when nothing is configured', () => {
        expect(knowledgeBaseChunker.settings()).toEqual({ size: 2000, overlap: 200 })
    })
})
