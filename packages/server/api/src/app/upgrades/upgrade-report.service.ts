import { isNil, tryCatch } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import {
    BreakingChange,
    ReleaseFeedEntry,
    ReleaseKind,
    releaseVersion,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    UpgradeFeedFreshness,
    UpgradeFindingLevel,
    UpgradeReport,
    UpgradeReportItem,
    UpgradeReportItemStatus,
    UpgradeReviewReason,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { releaseFeedService } from '../release-feed/release-feed.service'
import { BUILT_IN_UPGRADE_CHECKS, BuiltInUpgradeCheck, BuiltInUpgradeCheckParams } from './built-in-checks'
import { upgradeCheckEngine } from './checks/upgrade-check-engine'
import { installMethod } from './install-method'

export const upgradeReportService = (log: FastifyBaseLogger) => ({
    async get({ platformId, target }: { platformId: string, target: string }): Promise<UpgradeReport> {
        const feed = await releaseFeedService(log).get()
        const runningTag = apVersionUtil.getRunningTag()
        const entries = entriesBetween({ entries: feed.entries, running: runningTag, target })
        const breakingChanges = breakingChangesOf({ entries })
        const items: UpgradeReportItem[] = []
        let checksRun = 0
        for (const breakingChange of breakingChanges) {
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
            items.push(fromResult({ breakingChange, result }))
        }
        for (const builtIn of BUILT_IN_UPGRADE_CHECKS) {
            items.push(...await runBuiltIn({ builtIn, params: { platformId, runningTag, runningEntry: feed.entries.find((entry) => entry.tag === runningTag), target, entries, log } }))
        }
        return { runningTag, target, installMethod: installMethod.detect({ env: process.env }), feedStatus: feed.status, feedFreshness: freshness({ fetchedAt: feed.fetchedAt, now: Date.now() }), items }
    },
})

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
