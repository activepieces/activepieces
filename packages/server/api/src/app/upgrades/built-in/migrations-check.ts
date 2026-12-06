import { BreakingChangeImpact, BuiltInUpgradeCheckId, ReleaseFeedEntry, UpgradeFindingLevel, UpgradeReportItem, UpgradeReportItemStatus } from '@activepieces/shared'
import { BuiltInUpgradeCheckParams } from '../built-in-checks'

async function run({ runningTag, entries }: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]> {
    return releasesWithMigrations({ entries, runningTag }).map((entry) => itemFor({ entry, runningTag }))
}

function releasesWithMigrations({ entries, runningTag }: { entries: ReleaseFeedEntry[], runningTag: string }): ReleaseFeedEntry[] {
    const running = baseVersion({ tag: runningTag })
    const notYetRun = entries.filter((entry) => baseVersion({ tag: entry.tag }) !== running)
    const latestPerVersion = new Map(notYetRun.map((entry) => [baseVersion({ tag: entry.tag }), entry]))
    return [...latestPerVersion.values()].filter((entry) => entry.migrations.blocking + entry.migrations.background > 0)
}

function itemFor({ entry, runningTag }: { entry: ReleaseFeedEntry, runningTag: string }): UpgradeReportItem {
    const { blocking, background, breaking } = entry.migrations
    const base = {
        noteId: `${BuiltInUpgradeCheckId.MIGRATIONS}/${entry.tag}`,
        release: entry.tag,
        title: `${entry.tag} runs ${plural({ count: blocking, noun: 'blocking migration' })} at startup and ${plural({ count: background, noun: 'background migration' })} after it`,
        migrations: entry.migrations,
    }
    if (breaking.length === 0) {
        return { ...base, status: UpgradeReportItemStatus.PASS, findings: [] }
    }
    return {
        ...base,
        impact: BreakingChangeImpact.FLOWS_MAY_FAIL,
        status: UpgradeReportItemStatus.AFFECTED,
        findings: breaking.map((name) => ({
            noteId: base.noteId,
            checkId: BuiltInUpgradeCheckId.MIGRATIONS,
            impact: BreakingChangeImpact.FLOWS_MAY_FAIL,
            level: UpgradeFindingLevel.AFFECTED,
            subject: {},
            detail: `Migration ${name} cannot be rolled back, so going back to ${runningTag} after it runs needs a database backup taken before the upgrade`,
        })),
    }
}

function baseVersion({ tag }: { tag: string }): string {
    return tag.split('-')[0]
}

function plural({ count, noun }: { count: number, noun: string }): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`
}

export const migrationsCheck = { id: BuiltInUpgradeCheckId.MIGRATIONS, run, releasesWithMigrations }
