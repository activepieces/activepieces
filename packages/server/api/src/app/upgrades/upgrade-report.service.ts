import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import {
    BreakingChange,
    ReleaseFeedEntry,
    ReleaseKind,
    releaseVersion,
    upgradeBuiltInItemId,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    UpgradeFeedFreshness,
    UpgradeFindingLevel,
    UpgradeItemStatusRecord,
    UpgradeReport,
    UpgradeReportItem,
    UpgradeReportItemStatus,
    UpgradeReportRelease,
    UpgradeReviewReason,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { DataSource } from 'typeorm'
import { releaseFeedService } from '../release-feed/release-feed.service'
import { pieceMigrationsCheck } from './built-in/piece-migrations-check'
import { BUILT_IN_UPGRADE_CHECKS, BuiltInUpgradeCheck, BuiltInUpgradeCheckParams, StatementTimeout } from './built-in-checks'
import { upgradeCheckEngine } from './checks/upgrade-check-engine'
import { installMethod } from './install-method'
import { UpgradeCheckRunResults } from './store/upgrade-check-run.entity'
import { upgradeCheckRunService } from './store/upgrade-check-run.service'
import { upgradeItemStatusService } from './store/upgrade-item-status.service'

export const upgradeReportService = (log: FastifyBaseLogger) => ({
    async get({ platformId, target: requestedTarget, refresh = false }: { platformId: string, target?: string, refresh?: boolean }): Promise<UpgradeReport> {
        const feed = await releaseFeedService(log).get({ force: refresh })
        if (!isNil(requestedTarget)) {
            assertInFeed({ entries: feed.entries, target: requestedTarget })
        }
        const runningTag = apVersionUtil.getRunningTag()
        const latestTag = apVersionUtil.getLatestRelease({ entries: feed.entries })
        const hotfixTag = apVersionUtil.getHotfixOnLine({ entries: feed.entries, running: runningTag })
        const target = requestedTarget ?? defaultTarget({ runningTag, candidates: [latestTag, hotfixTag] })
        const run = await upgradeCheckRunService(log).current({
            platformId,
            runningTag,
            entries: feed.entries,
            refresh,
            runChecks: ({ previous }) => runChecks({ platformId, runningTag, entries: feed.entries, previous, log }),
        })
        const stored = new Map(run.results.breakingChanges.map((item) => [breakingChangeKey({ breakingChange: { id: item.itemId, release: item.release } }), item]))
        const breakingChanges = breakingChangesOf({ entries: entriesBetween({ entries: feed.entries, running: runningTag, target }) })
        const reportItems = [
            ...breakingChanges.flatMap((breakingChange) => {
                const item = stored.get(breakingChangeKey({ breakingChange }))
                return isNil(item) ? [] : [{ ...item, ...itemBase({ breakingChange }), body: breakingChange.body }]
            }),
            ...(run.results.builtIns.find((builtIn) => builtIn.target === target)?.items ?? []),
        ]
        const databaseChangesId = upgradeBuiltInItemId.databaseChanges({ target })
        const statuses = new Map((await upgradeItemStatusService(log).listForItems({ platformId, itemIds: [...reportItems.map((item) => item.itemId), databaseChangesId] })).map((status) => [status.itemId, status]))
        const databaseChanges = statuses.get(databaseChangesId)
        const items = reportItems.map((item) => withStatus({ item, status: statuses.get(item.itemId) ?? (upgradeBuiltInItemId.isMigrations({ itemId: item.itemId }) ? databaseChanges : undefined) }))
        return {
            runningTag,
            runningImageDigest: feed.entries.find((entry) => entry.tag === runningTag)?.imageDigest ?? null,
            latestTag,
            hotfixTag,
            target,
            checkedAt: dayjs(run.checkedAt).toISOString(),
            installMethod: installMethod.detect({ env: process.env }),
            feedStatus: feed.status,
            feedFreshness: freshness({ fetchedAt: feed.fetchedAt, now: Date.now() }),
            items,
            releases: newerReleases({ entries: feed.entries, runningTag }),
        }
    },
})

async function runChecks({ platformId, runningTag, entries, previous, log }: RunChecksParams): Promise<UpgradeCheckRunResults> {
    const newer = entries.filter((entry) => releaseVersion.compare({ a: entry.tag, b: runningTag }) > 0).sort((a, b) => releaseVersion.compare({ a: a.tag, b: b.tag }))
    const scopes = [newer.filter((entry) => entry.kind !== ReleaseKind.RC), ...newer.filter((entry) => entry.kind === ReleaseKind.RC).map((rc) => entriesBetween({ entries, running: runningTag, target: rc.tag }))]
    const breakingChanges = scopes.flatMap((scope) => breakingChangesOf({ entries: scope }))
    const items: UpgradeReportItem[] = []
    const evaluated = new Map<string, UpgradeReportItem>()
    let checksRun = 0
    for (const breakingChange of breakingChanges.filter((candidate, index) => breakingChanges.findIndex((other) => breakingChangeKey({ breakingChange: other }) === breakingChangeKey({ breakingChange: candidate })) === index)) {
        const same = evaluated.get(`${breakingChange.id} ${JSON.stringify(breakingChange.check ?? null)}`)
        if (!isNil(same)) {
            items.push({ ...same, ...itemBase({ breakingChange }) })
            continue
        }
        if (isNil(breakingChange.check)) {
            items.push(review({ breakingChange, reason: UpgradeReviewReason.NO_CHECK }))
            continue
        }
        const checks = leafCount({ node: breakingChange.check })
        if (checksRun + checks > MAX_CHECKS_PER_REPORT) {
            items.push(review({ breakingChange, reason: UpgradeReviewReason.CHECK_LIMIT }))
            continue
        }
        checksRun += checks
        const result = await upgradeCheckEngine(log).evaluate({ platformId, breakingChange: { id: breakingChange.id, release: breakingChange.release, impact: breakingChange.impact, check: breakingChange.check } })
        const item = fromResult({ breakingChange, result })
        if (result.status !== UpgradeCheckStatus.UNSUPPORTED) {
            evaluated.set(`${breakingChange.id} ${JSON.stringify(breakingChange.check)}`, item)
        }
        items.push(item)
    }
    const statementTimeouts = new Map<DataSource, Promise<StatementTimeout>>()
    const pieceSteps = pieceMigrationsCheck.scanOnce({ platformId, entries: newer })
    const builtIns: UpgradeCheckRunResults['builtIns'] = []
    for (const { tag: target } of newer) {
        const targetItems: UpgradeReportItem[] = []
        for (const builtIn of BUILT_IN_UPGRADE_CHECKS) {
            targetItems.push(...await runBuiltIn({ builtIn, params: { platformId, runningTag, runningEntry: entries.find((entry) => entry.tag === runningTag), target, entries: entriesBetween({ entries, running: runningTag, target }), log, statementTimeouts, pieceSteps } }))
        }
        builtIns.push({ target, items: keepPrevious({ items: targetItems, previous: previous?.builtIns.find((builtIn) => builtIn.target === target)?.items }) })
    }
    return { breakingChanges: keepPrevious({ items, previous: previous?.breakingChanges }), builtIns }
}

function defaultTarget({ runningTag, candidates }: { runningTag: string, candidates: (string | null)[] }): string {
    return candidates.reduce<string>((highest, candidate) => !isNil(candidate) && releaseVersion.compare({ a: candidate, b: highest }) > 0 ? candidate : highest, runningTag)
}

function newerReleases({ entries, runningTag }: { entries: ReleaseFeedEntry[], runningTag: string }): UpgradeReportRelease[] {
    return entries
        .filter((entry) => releaseVersion.compare({ a: entry.tag, b: runningTag }) > 0)
        .sort((a, b) => releaseVersion.compare({ a: b.tag, b: a.tag }))
        .map((entry) => ({
            tag: entry.tag,
            releasedAt: entry.releasedAt,
            kind: entry.kind,
            ...(isNil(entry.avoid) ? {} : { avoid: entry.avoid }),
            ...(isNil(entry.releaseNotes) ? {} : { releaseNotes: entry.releaseNotes }),
            breakingChanges: entry.breakingChanges.map((breakingChange) => ({ id: breakingChange.id, title: breakingChange.title })),
        }))
}

function keepPrevious({ items, previous }: { items: UpgradeReportItem[], previous: UpgradeReportItem[] | undefined }): UpgradeReportItem[] {
    return items.map((item) => item.status !== UpgradeReportItemStatus.ERROR ? item : previous?.find((kept) => kept.itemId === item.itemId && kept.release === item.release && kept.status !== UpgradeReportItemStatus.ERROR) ?? item)
}

function withStatus({ item, status }: { item: UpgradeReportItem, status: UpgradeItemStatusRecord | undefined }): UpgradeReportItem {
    return isNil(status) ? item : { ...item, itemStatus: status }
}

function breakingChangeKey({ breakingChange }: { breakingChange: { id: string, release: string } }): string {
    return `${breakingChange.release} ${breakingChange.id}`
}

function assertInFeed({ entries, target }: { entries: ReleaseFeedEntry[], target: string }): void {
    if (!entries.some((entry) => entry.tag === target)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Release ${target} is not in the release feed` },
        })
    }
}

function entriesBetween({ entries, running, target }: { entries: ReleaseFeedEntry[], running: string, target: string }): ReleaseFeedEntry[] {
    return entries
        .filter((entry) => releaseVersion.compare({ a: entry.tag, b: running }) > 0 && releaseVersion.compare({ a: entry.tag, b: target }) <= 0)
        .filter((entry) => entry.kind !== ReleaseKind.RC || entry.tag === target)
        .sort((a, b) => releaseVersion.compare({ a: a.tag, b: b.tag }))
}

function breakingChangesOf({ entries }: { entries: ReleaseFeedEntry[] }): ReportBreakingChange[] {
    const breakingChanges = entries.flatMap((entry) => entry.breakingChanges.map((breakingChange) => ({ ...breakingChange, release: entry.tag })))
    return breakingChanges.filter((breakingChange, index) => breakingChanges.findIndex((other) => other.id === breakingChange.id) === index)
}

function freshness({ fetchedAt, now }: { fetchedAt: string | null, now: number }): UpgradeFeedFreshness {
    if (isNil(fetchedAt)) {
        return { fetchedAt: null, ageSeconds: null, stale: true }
    }
    const ageSeconds = Math.max(0, Math.floor((now - Date.parse(fetchedAt)) / 1000))
    return { fetchedAt, ageSeconds, stale: ageSeconds > FEED_STALE_AFTER_SECONDS }
}

function leafCount({ node }: { node: unknown }): number {
    if (typeof node !== 'object' || node === null || !('checks' in node) || !Array.isArray(node.checks)) {
        return 1
    }
    return Math.max(1, node.checks.reduce((total: number, child: unknown) => total + leafCount({ node: child }), 0))
}

function fromResult({ breakingChange, result }: { breakingChange: ReportBreakingChange, result: UpgradeCheckResult }): UpgradeReportItem {
    if (result.status === UpgradeCheckStatus.UNSUPPORTED) {
        return { ...review({ breakingChange, reason: UpgradeReviewReason.UNSUPPORTED }), runnableFrom: result.runnableFrom, findings: result.findings }
    }
    return { ...itemBase({ breakingChange }), status: STATUS_OF_RESULT[result.status], findings: result.findings }
}

function review({ breakingChange, reason }: { breakingChange: ReportBreakingChange, reason: UpgradeReviewReason }): UpgradeReportItem {
    return { ...itemBase({ breakingChange }), status: UpgradeReportItemStatus.REVIEW, reviewReason: reason, findings: [] }
}

function itemBase({ breakingChange }: { breakingChange: ReportBreakingChange }): Pick<UpgradeReportItem, 'itemId' | 'release' | 'title' | 'impact' | 'affects'> {
    return { itemId: breakingChange.id, release: breakingChange.release, title: breakingChange.title, ...(isNil(breakingChange.impact) ? {} : { impact: breakingChange.impact }), ...(isNil(breakingChange.affects) ? {} : { affects: breakingChange.affects }) }
}

async function runBuiltIn({ builtIn, params }: { builtIn: BuiltInUpgradeCheck, params: BuiltInUpgradeCheckParams }): Promise<UpgradeReportItem[]> {
    const { data, error } = await tryCatch(() => builtIn.run(params))
    if (error === null) {
        return data
    }
    params.log.warn({ error, check: { id: builtIn.id } }, 'Built-in upgrade check failed to run')
    return [{
        itemId: builtIn.id,
        release: params.target,
        title: builtIn.id,
        status: UpgradeReportItemStatus.ERROR,
        findings: [{ itemId: builtIn.id, checkId: builtIn.id, level: UpgradeFindingLevel.ERROR, subject: {}, detail: 'The check failed to run' }],
    }]
}

const MAX_CHECKS_PER_REPORT = 200

const FEED_STALE_AFTER_SECONDS = 24 * 60 * 60

const STATUS_OF_RESULT: Record<Exclude<UpgradeCheckStatus, UpgradeCheckStatus.UNSUPPORTED>, UpgradeReportItemStatus> = {
    [UpgradeCheckStatus.PASS]: UpgradeReportItemStatus.PASS,
    [UpgradeCheckStatus.AFFECTED]: UpgradeReportItemStatus.AFFECTED,
    [UpgradeCheckStatus.ERROR]: UpgradeReportItemStatus.ERROR,
}

type ReportBreakingChange = BreakingChange & {
    release: string
}

type RunChecksParams = {
    platformId: string
    runningTag: string
    entries: ReleaseFeedEntry[]
    previous: UpgradeCheckRunResults | null
    log: FastifyBaseLogger
}
