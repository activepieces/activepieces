import { UpgradeCheck, UpgradeCheckKind, UpgradeCheckNode, upgradeCheckValidation, upgradeCheckVersion, UpgradeRowsCheck } from '@activepieces/shared'
import { readableEntities, ReadableEntityCatalog } from '../../../../src/app/upgrades/checks/readable-entities'
import publishedChecks from '../../../fixtures/upgrade-checks/published-checks.json'

let catalog: ReadableEntityCatalog

beforeAll(async () => {
    catalog = await readableEntities.offline()
})

describe('published upgrade checks (append every check a release publishes to published-checks.json)', () => {
    it.each(publishedChecks.map((published) => [published.id, published.check]))('%s still runs on this engine', (_id, raw) => {
        const current = upgradeCheckVersion.toCurrent({ check: raw })
        const parsed = UpgradeCheck.safeParse(current)

        expect(parsed.success).toBe(true)
        if (!parsed.success) {
            return
        }
        expect(upgradeCheckValidation.problems({ check: parsed.data })).toEqual([])
        expect(rowsLeaves({ node: parsed.data }).flatMap((check) => readableEntities.problems({ check, catalog }))).toEqual([])
    })
})

function rowsLeaves({ node }: { node: UpgradeCheckNode }): UpgradeRowsCheck[] {
    switch (node.kind) {
        case UpgradeCheckKind.ALL_OF:
        case UpgradeCheckKind.ANY_OF:
            return node.checks.flatMap((child) => rowsLeaves({ node: child }))
        case UpgradeCheckKind.ROWS:
            return [node]
        default:
            return []
    }
}
