import { describe, expect, it } from 'vitest'
import { agentReceiptTitle } from '../../src/lib/ee/agent/receipt-title'

describe('agentReceiptTitle.of', () => {
    it.each([
        { name: 'keeps a title as written', raw: 'Added 6 leads to the Leads sheet', expected: 'Added 6 leads to the Leads sheet' },
        { name: 'trims surrounding space', raw: '  Sent the recap  ', expected: 'Sent the recap' },
        { name: 'treats a missing title as none', raw: undefined, expected: undefined },
        { name: 'treats an empty title as none', raw: '', expected: undefined },
        { name: 'treats a blank title as none', raw: '   \n ', expected: undefined },
        { name: 'ignores a non-string title', raw: 42, expected: undefined },
    ])('$name', ({ raw, expected }) => {
        expect(agentReceiptTitle.of(raw)).toBe(expected)
    })

    it('cuts a title over 80 characters to 80 with an ellipsis', () => {
        const title = agentReceiptTitle.of('a'.repeat(120))

        expect(title).toHaveLength(80)
        expect(title?.endsWith('…')).toBe(true)
    })

    it('cuts between whole emoji, never through one', () => {
        const title = agentReceiptTitle.of('😀'.repeat(100))

        expect(Array.from(title ?? '')).toHaveLength(80)
        expect(title).toBe(`${'😀'.repeat(79)}…`)
    })

    it('keeps a title of exactly 80 characters whole', () => {
        expect(agentReceiptTitle.of('b'.repeat(80))).toBe('b'.repeat(80))
    })
})
