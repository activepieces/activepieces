import { UPGRADE_ROWS_EXCLUSIONS, UpgradeCheckKind, UpgradeFindingSubjectField, UpgradeRowsCheck, upgradeRowsRules } from '@activepieces/shared'
import { EntityShape, ReadableColumnKind, readableEntities, ReadableEntityCatalog, ReadableEntityScope } from '../../../../src/app/upgrades/checks/readable-entities'

let catalog: ReadableEntityCatalog

beforeAll(async () => {
    catalog = await readableEntities.offline()
})

describe('readable entities from the TypeORM metadata', () => {
    it('classifies every registered entity as readable or excluded with a reason', () => {
        expect(catalog.unclassified).toEqual([])
        expect(catalog.staleExclusions).toEqual([])
        expect(catalog.readable.length).toBeGreaterThan(0)
        expect(catalog.readable.map((entity) => entity.name)).toEqual(expect.arrayContaining(['flow', 'app_connection', 'project']))
        expect([...catalog.excluded.keys()]).toEqual(expect.arrayContaining(['user_identity', 'secret_manager_connection', 'flow_run']))
    })

    it('never exposes a secret column', () => {
        const exposed = catalog.readable.flatMap((entity) => entity.columns.filter((column) => upgradeRowsRules.isSecretColumn({ entity: entity.name, column: column.name })).map((column) => `${entity.name}.${column.name}`))
        expect(exposed).toEqual([])
        const columns = (name: string) => catalog.readable.find((entity) => entity.name === name)?.columns.map((column) => column.name) ?? []
        expect(columns('app_connection')).not.toContain('value')
        expect(columns('oauth_app')).not.toContain('clientSecret')
        expect(columns('api_key')).not.toContain('hashedValue')
        expect(columns('app_connection')).toContain('pieceName')
    })

    it('reports an unlisted entity with no scope, a stale exclusion and a secret column', () => {
        const derived = readableEntities.derive({ entities: [
            entity({ name: 'mystery', columns: ['name'] }),
            entity({ name: 'flag', columns: ['platformId'] }),
            entity({ name: 'app_connection', columns: ['platformId', 'pieceName', 'value', 'clientSecret'] }),
        ] })

        expect(derived.unclassified).toEqual(['mystery'])
        expect(derived.staleExclusions).toContain('flag')
        expect(derived.staleExclusions).toContain('flow_run')
        expect(derived.staleExclusions).toHaveLength(Object.keys(UPGRADE_ROWS_EXCLUSIONS).length)
        expect(derived.readable.find((readable) => readable.name === 'app_connection')?.columns.map((column) => column.name)).toEqual(['platformId', 'pieceName'])
    })

    it('scopes an entity with both platformId and projectId through either one', () => {
        const derived = readableEntities.derive({ entities: [
            entity({ name: 'both', columns: ['platformId', 'projectId'] }),
            entity({ name: 'platform_only', columns: ['platformId'] }),
            entity({ name: 'project_only', columns: ['projectId'] }),
        ] })
        expect(derived.readable.map((readable) => [readable.name, readable.scope])).toEqual([
            ['both', ReadableEntityScope.PLATFORM_OR_PROJECT],
            ['platform_only', ReadableEntityScope.PLATFORM],
            ['project_only', ReadableEntityScope.PROJECT],
        ])
        expect(catalog.readable.find((readable) => readable.name === 'mcp_server')?.scope).toBe(ReadableEntityScope.PLATFORM_OR_PROJECT)
    })

    it('accepts a readable rows check and explains every other one', () => {
        const check = (fields: Partial<UpgradeRowsCheck>): UpgradeRowsCheck => ({ kind: UpgradeCheckKind.ROWS, entity: 'app_connection', where: [], min: 1, subject: { field: UpgradeFindingSubjectField.CONNECTION_ID, column: 'id' }, ...fields })
        const problems = (fields: Partial<UpgradeRowsCheck>) => readableEntities.problems({ check: check(fields), catalog })

        expect(problems({ where: [{ op: 'eq', column: 'pieceName', value: '@activepieces/piece-slack' }, { op: 'in', column: 'type', values: ['OAUTH2'] }, { op: 'eq', column: 'metadata', path: ['region'], value: 'eu' }] })).toEqual([])
        expect(problems({ entity: 'flow', subject: { field: UpgradeFindingSubjectField.FLOW_ID, column: 'id' }, where: [{ op: 'notNull', column: 'publishedVersionId' }] })).toEqual([])
        expect(problems({ entity: 'not_an_entity' })).toEqual([{ unsupported: true, message: 'entity "not_an_entity" does not exist in this version' }])
        expect(problems({ entity: 'user_identity' })).toEqual([{ unsupported: false, message: 'entity "user_identity" is excluded from rows checks (personal-data)' }])
        expect(problems({ where: [{ op: 'isNull', column: 'value' }] })).toEqual([{ unsupported: false, message: 'column "app_connection.value" is secret' }])
        expect(problems({ where: [{ op: 'eq', column: 'brandNewColumn', value: 1 }] })).toEqual([{ unsupported: true, message: 'column "app_connection.brandNewColumn" does not exist in this version' }])
        expect(problems({ where: [{ op: 'eq', column: 'metadata', value: 'eu' }] })[0].unsupported).toBe(false)
        expect(problems({ where: [{ op: 'eq', column: 'pieceName', path: ['a'], value: 'x' }] })[0].unsupported).toBe(false)
        expect(problems({ where: [{ op: 'in', column: 'projectIds', values: ['x'] }] })[0].unsupported).toBe(false)
        expect(problems({ subject: { field: UpgradeFindingSubjectField.CONNECTION_ID, column: 'displayName' } })[0].message).toContain('cannot be used for the subject')
        expect(problems({ entity: 'flow', subject: { field: UpgradeFindingSubjectField.PROJECT_ID, column: 'projectId' } })).toEqual([])
        expect(problems({ subject: { field: UpgradeFindingSubjectField.PROJECT_ID, column: 'projectId' } })).toEqual([{ unsupported: false, message: 'entity "app_connection" has no projectId column, so it cannot report projects' }])
    })
})

function entity({ name, columns }: { name: string, columns: string[] }): EntityShape {
    return { name, tableName: name, deletedColumn: null, columns: columns.map((column) => ({ name: column, databaseName: column, kind: ReadableColumnKind.SCALAR })) }
}
