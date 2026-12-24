import { describe, expect, it } from 'vitest'
import { STANDARD_OBJECT_TYPES } from '../src/lib/common/constants'

describe('PIE-1450 association object types', () => {
    it('offers products, notes, tasks, calls, meetings, emails', () => {
        const values = STANDARD_OBJECT_TYPES.map((t) => String(t.value))
        for (const t of ['products', 'notes', 'tasks', 'calls', 'meetings', 'emails']) expect(values).toContain(t)
    })
})
