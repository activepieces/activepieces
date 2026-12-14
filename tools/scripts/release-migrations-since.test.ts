import { describe, expect, it } from 'bun:test'
import { releaseMigrationsSince } from './release-migrations-since'

const TAGS = ['0.93.0-rc.1', '0.93.0', '0.93.1', '0.94.0-rc.1', '0.94.0', '0.94.0-hotfix.1', '0.94.0-hotfix.2', '0.95.0-rc.1', 'not-a-tag', 'v0.1.0']

describe('previousTag', () => {
    it('compares a minor release with the previous release, skipping hotfixes and release candidates', () => {
        expect(releaseMigrationsSince.previousTag({ tag: '0.95.0', tags: TAGS })).toBe('0.94.0')
    })

    it('compares a patch release with the release before it on its line', () => {
        expect(releaseMigrationsSince.previousTag({ tag: '0.94.1', tags: TAGS })).toBe('0.94.0')
    })

    it('compares a release candidate with the previous release', () => {
        expect(releaseMigrationsSince.previousTag({ tag: '0.95.0-rc.2', tags: TAGS })).toBe('0.94.0')
    })

    it('compares the first hotfix with the release it fixes', () => {
        expect(releaseMigrationsSince.previousTag({ tag: '0.94.0-hotfix.1', tags: TAGS })).toBe('0.94.0')
    })

    it('compares a later hotfix with the previous hotfix on its line, never another line', () => {
        expect(releaseMigrationsSince.previousTag({ tag: '0.94.0-hotfix.3', tags: TAGS })).toBe('0.94.0-hotfix.2')
        expect(releaseMigrationsSince.previousTag({ tag: '0.93.0-hotfix.1', tags: TAGS })).toBe('0.93.0')
    })

    it('has no previous tag for the first release', () => {
        expect(releaseMigrationsSince.previousTag({ tag: '0.93.0', tags: ['0.93.0-rc.1'] })).toBeUndefined()
    })

    it('refuses a tag that is not a release tag', () => {
        expect(() => releaseMigrationsSince.previousTag({ tag: 'v1', tags: TAGS })).toThrow('not a release tag')
    })
})

describe('addedSince', () => {
    const previousSource = 'import { AddFoo1880000000000 } from "./x"\nexport const getMigrations = () => [AddFoo1880000000000, AddBar1881000000000]\n'

    it('keeps only the migrations the previous tag did not register', () => {
        expect(releaseMigrationsSince.addedSince({ names: ['AddFoo1880000000000', 'AddBar1881000000000', 'AddBaz1882000000000'], previousSource })).toEqual(['AddBaz1882000000000'])
    })

    it('matches whole identifiers only', () => {
        expect(releaseMigrationsSince.addedSince({ names: ['AddFoo188000000000'], previousSource })).toEqual(['AddFoo188000000000'])
    })

    it('counts every migration when there is no previous tag', () => {
        expect(releaseMigrationsSince.addedSince({ names: ['AddFoo1880000000000'], previousSource: undefined })).toEqual(['AddFoo1880000000000'])
    })
})
