import { describe, expect, it } from 'vitest'
import { releaseVersion } from '../../../src'

describe('releaseVersion.compare', () => {
    it('sorts an rc before its release and a hotfix after it', () => {
        const shuffled = ['0.93.0-hotfix.1', '0.93.0', '0.93.0-rc.2', '0.92.10', '0.93.0-hotfix.10', '0.93.0-rc.10', '0.93.0-hotfix.2', '0.93.1-rc.1']
        expect([...shuffled].sort((a, b) => releaseVersion.compare({ a, b }))).toEqual([
            '0.92.10',
            '0.93.0-rc.2',
            '0.93.0-rc.10',
            '0.93.0',
            '0.93.0-hotfix.1',
            '0.93.0-hotfix.2',
            '0.93.0-hotfix.10',
            '0.93.1-rc.1',
        ])
    })

    it.each([
        ['0.93.0-rc.1', '0.93.0'],
        ['0.93.0', '0.93.0-hotfix.1'],
        ['0.93.0-rc.9', '0.93.0-hotfix.1'],
        ['0.93.0-hotfix.9', '0.93.1-rc.1'],
        ['0.9.0', '0.10.0'],
        ['0.93.2', '0.93.10'],
        ['0.93.0-rc.2', '0.93.0-rc.10'],
    ])('puts %s below %s', (lower, higher) => {
        expect(releaseVersion.compare({ a: lower, b: higher })).toBeLessThan(0)
        expect(releaseVersion.compare({ a: higher, b: lower })).toBeGreaterThan(0)
    })

    it('treats equal tags as equal', () => {
        expect(releaseVersion.compare({ a: '0.93.0', b: '0.93.0' })).toBe(0)
        expect(releaseVersion.compare({ a: '0.93.0-hotfix.2', b: '0.93.0-hotfix.2' })).toBe(0)
        expect(releaseVersion.compare({ a: '0.93.0-rc.1', b: '0.93.0-rc.1' })).toBe(0)
    })
})
