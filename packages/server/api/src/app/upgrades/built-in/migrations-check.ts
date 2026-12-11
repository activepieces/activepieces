import { isNil } from '@activepieces/core-utils'
import { BreakingChangeImpact, BuiltInUpgradeCheckId, ReleaseFeedEntry, releaseVersion, UpgradeFindingLevel, UpgradeReportItem, UpgradeReportItemStatus } from '@activepieces/shared'
import { BuiltInUpgradeCheckParams } from '../built-in-checks'

async function run({ runningTag, runningEntry, entries }: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]> {
    return releasesWithMigrations({ entries, runningTag, runningEntry }).map((entry) => itemFor({ entry, runningTag }))
}

function releasesWithMigrations({ entries, runningTag, runningEntry }: { entries: ReleaseFeedEntry[], runningTag: string, runningEntry: ReleaseFeedEntry | undefined }): ReleaseFeedEntry[] {
    const running = baseVersion({ tag: runningTag })
    const latestPerVersion = new Map(entries.map((entry) => [baseVersion({ tag: entry.tag }), entry]))
    return [...latestPerVersion.values()]
        .map((entry) => baseVersion({ tag: entry.tag }) === running ? notYetRun({ entry, runningTag, runningEntry }) : entry)
        .filter((entry) => entry.migrations.blocking + entry.migrations.background > 0)
}

function notYetRun({ entry, runningTag, runningEntry }: { entry: ReleaseFeedEntry, runningTag: string, runningEntry: ReleaseFeedEntry | undefined }): ReleaseFeedEntry {
    if (isNil(runningEntry)) {
        const isPrerelease = releaseVersion.compare({ a: runningTag, b: baseVersion({ tag: runningTag }) }) < 0
        return isPrerelease ? entry : { ...entry, migrations: { blocking: 0, background: 0, breaking: [] } }
    }
    const ran = runningEntry.migrations
    return {
        ...entry,
        migrations: {
            blocking: Math.max(0, entry.migrations.blocking - ran.blocking),
            background: Math.max(0, entry.migrations.background - ran.background),
            breaking: entry.migrations.breaking.filter((name) => !ran.breaking.includes(name)),
        },
    }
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
