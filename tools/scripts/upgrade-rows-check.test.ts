import { describe, expect, it } from 'bun:test'
import { execFileSync } from 'child_process'
import { existsSync } from 'fs'

const run = (checks: unknown[]): string[] => JSON.parse(execFileSync('bun', ['tools/scripts/upgrade-rows-check.ts'], { input: JSON.stringify(checks), encoding: 'utf-8' }).trim().split('\n').pop() ?? '[]')

const serverPackagesBuilt = ['packages/core/utils/dist', 'packages/core/shared/dist', 'packages/server/utils/dist'].every((dir) => existsSync(dir))

const rows = (fields: Record<string, unknown>) => ({ kind: 'rows', entity: 'app_connection', where: [], min: 1, subject: { field: 'connectionId', column: 'id' }, ...fields })

describe('upgrade-rows-check', () => {
    it.skipIf(!serverPackagesBuilt)('checks rows checks against the entity metadata of the server code', () => {
        expect(run([
            { label: 'ok.md: check', check: rows({ where: [{ op: 'eq', column: 'pieceName', value: '@activepieces/piece-slack' }] }) },
            { label: 'excluded.md: check', check: rows({ entity: 'flow_run' }) },
            { label: 'secret.md: check.checks.1', check: rows({ where: [{ op: 'notNull', column: 'value' }] }) },
            { label: 'typo.md: check', check: rows({ where: [{ op: 'eq', column: 'pieceNmae', value: 'x' }] }) },
        ])).toEqual([
            'excluded.md: check: entity "flow_run" is excluded from rows checks (log-sized)',
            'secret.md: check.checks.1: column "app_connection.value" is secret',
            'typo.md: check: column "app_connection.pieceNmae" does not exist in this version',
        ])
    }, 60_000)
})
