import { describe, expect, it } from 'vitest'
import { crossProjectPage } from '../../../../src/app/project/cross-project-page'

describe('crossProjectPage.size', () => {
    it.each([undefined, -1, -5, 0, -0.5])('falls back to the largest page for a missing or non-positive limit %j, so it never reaches Paginator.NO_LIMIT', (requested) => {
        expect(crossProjectPage.size(requested)).toBe(crossProjectPage.MAX_PAGE_SIZE)
    })

    it.each([[5000, 1000], [1001, 1000], [1000, 1000]])('caps the limit %j at %j', (requested, expected) => {
        expect(crossProjectPage.size(requested)).toBe(expected)
    })

    it.each([[1, 1], [20, 20], [999, 999], [2.7, 2]])('keeps the limit %j as %j', (requested, expected) => {
        expect(crossProjectPage.size(requested)).toBe(expected)
    })
})
