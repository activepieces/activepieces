import { isNil } from '@activepieces/core-utils'
import { BreakingChangeImpact, BuiltInUpgradeCheckId, ReleaseFeedEntry, ReleaseKind, UpgradeFindingLevel, UpgradeReportItem, UpgradeReportItemStatus } from '@activepieces/shared'
import { BuiltInUpgradeCheckParams } from '../built-in-checks'

async function run({ runningTag, runningEntry, target, entries }: BuiltInUpgradeCheckParams): Promise<UpgradeReportItem[]> {
    const countedInFull = isNil(runningEntry) && isReleaseCandidate({ tag: runningTag })
    return releasesWithMigrations({ entries, runningTag, runningEntry, target }).map((entry) => itemFor({
        entry,
        runningTag,
        countedInFull: countedInFull && baseVersion({ tag: entry.tag }) === baseVersion({ tag: runningTag }),
    }))
}

function releasesWithMigrations({ entries, runningTag, runningEntry, target }: { entries: ReleaseFeedEntry[], runningTag: string, runningEntry: ReleaseFeedEntry | undefined, target: string }): ReleaseFeedEntry[] {
    return entries
        .filter((entry) => isOnPath({ entry, target }))
        .map((entry) => notYetRun({ entry, runningTag, runningEntry }))
        .filter((entry) => entry.migrations.blocking + entry.migrations.background > 0)
}

function isOnPath({ entry, target }: { entry: ReleaseFeedEntry, target: string }): boolean {
    switch (entry.kind) {
        case ReleaseKind.HOTFIX:
            return baseVersion({ tag: entry.tag }) === baseVersion({ tag: target })
        case ReleaseKind.RC:
            return entry.tag === target
        case ReleaseKind.MINOR:
        case ReleaseKind.PATCH:
            return true
    }
}

function notYetRun({ entry, runningTag, runningEntry }: { entry: ReleaseFeedEntry, runningTag: string, runningEntry: ReleaseFeedEntry | undefined }): ReleaseFeedEntry {
    if (isNil(runningEntry) || !isReleaseCandidate({ tag: runningTag }) || entry.kind === ReleaseKind.HOTFIX || baseVersion({ tag: entry.tag }) !== baseVersion({ tag: runningTag })) {
        return entry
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

function itemFor({ entry, runningTag, countedInFull }: { entry: ReleaseFeedEntry, runningTag: string, countedInFull: boolean }): UpgradeReportItem {
    const { blocking, background, breaking } = entry.migrations
    const caveat = countedInFull ? `, counting all of them because ${runningTag} is not in the release feed, so some may already have run` : ''
    const base = {
        noteId: `${BuiltInUpgradeCheckId.MIGRATIONS}/${entry.tag}`,
        release: entry.tag,
        title: `${entry.tag} runs ${plural({ count: blocking, noun: 'blocking migration' })} at startup and ${plural({ count: background, noun: 'background migration' })} after it${caveat}`,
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

function isReleaseCandidate({ tag }: { tag: string }): boolean {
    return /-rc\.\d+$/.test(tag)
}

function plural({ count, noun }: { count: number, noun: string }): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`
}

export const migrationsCheck = { id: BuiltInUpgradeCheckId.MIGRATIONS, run, releasesWithMigrations }
