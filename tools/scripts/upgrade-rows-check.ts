import { readFileSync } from 'fs'
import { plugin } from 'bun'
import { UpgradeRowsCheck } from '../../packages/core/shared/src/lib/core/upgrade-check/upgrade-check'

async function main(): Promise<void> {
    const input: unknown = JSON.parse(readFileSync(0, 'utf-8'))
    const checks = (Array.isArray(input) ? input : []).map((item: unknown) => parseInput({ item }))
    withoutNativeSqliteDriver()
    const { readableEntities } = await import('../../packages/server/api/src/app/upgrades/checks/readable-entities')
    const catalog = await readableEntities.offline()
    const problems = checks.flatMap(({ label, check }) => readableEntities.problems({ check, catalog }).map((problem) => `${label}: ${problem.message}`))
    console.log(JSON.stringify(problems))
    process.exit(0)
}

function parseInput({ item }: { item: unknown }): { label: string, check: UpgradeRowsCheck } {
    if (typeof item !== 'object' || item === null || !('label' in item) || typeof item.label !== 'string' || !('check' in item)) {
        throw new Error('Expected a list of { label, check }')
    }
    return { label: item.label, check: UpgradeRowsCheck.parse(item.check) }
}

function withoutNativeSqliteDriver(): void {
    plugin({
        name: 'entity-metadata-without-sqlite',
        setup(build) {
            build.module('sqlite3', () => ({ exports: { default: {} }, loader: 'object' }))
        },
    })
}

main().catch((error: unknown) => {
    console.error(error)
    process.exit(1)
})
