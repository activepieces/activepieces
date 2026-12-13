import { describe, expect, it } from 'bun:test'
import { DeclaredMigration, releasePieceMigrations } from './release-piece-migrations'

describe('release piece migrations', () => {
    it('diffs against the newest earlier release that is not a release candidate, hotfixes included', () => {
        const tags = ['0.97.0-rc.1', '0.96.1', '0.96.0', '0.95.2-hotfix.1', '0.95.2', '0.96.2-rc.1']
        expect(releasePieceMigrations.previousTag({ tags, tag: '0.97.0' })).toBe('0.96.1')
        expect(releasePieceMigrations.previousTag({ tags, tag: '0.97.0-rc.2' })).toBe('0.96.1')
        expect(releasePieceMigrations.previousTag({ tags, tag: '0.96.0' })).toBe('0.95.2-hotfix.1')
        expect(releasePieceMigrations.previousTag({ tags, tag: '0.95.2' })).toBeNull()
    })

    it('reads LATEST_FLOW_SCHEMA_VERSION from the source of a tag', () => {
        expect(releasePieceMigrations.latestSchemaVersionIn({ source: 'export const LATEST_FLOW_SCHEMA_VERSION = \'28\'\n' })).toBe(28)
        expect(releasePieceMigrations.latestSchemaVersionIn({ source: 'nothing here' })).toBeNull()
    })

    it('fills pieceMigrations from the declarations of the flow migrations the tag adds, and names the exempt ones', () => {
        const migrations: DeclaredMigration[] = [
            { targetSchemaVersion: undefined },
            { targetSchemaVersion: '23', movesPieces: { exempt: 'Register-driven' } },
            { targetSchemaVersion: '27', movesPieces: [{ piece: '@activepieces/piece-oracle-database', from: '0.1.11 || 0.1.12', to: '0.1.15' }] },
            { targetSchemaVersion: '28', movesPieces: [{ piece: '@activepieces/piece-google-drive', from: '>=0.7.0 <0.7.10', to: '0.7.10' }, { piece: '@activepieces/piece-ai', from: '<0.15.0', to: '0.15.0', actions: ['askAi'] }] },
            { targetSchemaVersion: '29' },
            { targetSchemaVersion: '30', movesPieces: { exempt: 'Moves nothing an admin can act on' } },
        ]

        expect(releasePieceMigrations.movesAddedSince({ migrations, previousSchemaVersion: 28 })).toEqual({
            moves: [
                { piece: '@activepieces/piece-google-drive', from: '>=0.7.0 <0.7.10', to: '0.7.10' },
                { piece: '@activepieces/piece-ai', from: '<0.15.0', to: '0.15.0', actions: ['askAi'] },
            ],
            exempt: ['v30: Moves nothing an admin can act on'],
        })
        expect(releasePieceMigrations.movesAddedSince({ migrations, previousSchemaVersion: 31 })).toEqual({ moves: [], exempt: [] })
    })

    it('reads the tags of a release feed', () => {
        expect(releasePieceMigrations.tagsIn({ feedText: JSON.stringify([{ tag: '0.96.0' }, { tag: '0.95.0' }]) })).toEqual(['0.96.0', '0.95.0'])
        expect(() => releasePieceMigrations.tagsIn({ feedText: '{}' })).toThrow('the release feed is not a JSON list')
    })
})
