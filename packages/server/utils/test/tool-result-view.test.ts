import { describe, expect, it } from 'vitest'
import { toolResultView } from '../src/tool-result-view'

const mcpEnvelope = (text: string) => ({ content: [{ type: 'text', text }], structuredContent: { big: 'y'.repeat(100_000) } })

describe('toolResultView', () => {
    it('measures only the text the model sees, not structuredContent', () => {
        expect(toolResultView.modelVisibleBytes(mcpEnvelope('hello'))).toBe(5)
    })
})
