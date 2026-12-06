import { isNil, tryCatch } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import {
    ReleaseFeedEntry,
    ReleaseKind,
    ReleaseNote,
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
        const notes = notesOf({ entries })
        const items: UpgradeReportItem[] = []
        let checksRun = 0
        for (const note of notes) {
            if (isNil(note.check)) {
                items.push(review({ note, reason: UpgradeReviewReason.NO_CHECK }))
                continue
            }
            const checks = leafCount({ node: note.check })
            if (checksRun + checks > MAX_CHECKS_PER_REPORT) {
                items.push(review({ note, reason: UpgradeReviewReason.CHECK_LIMIT }))
                continue
            }
            checksRun += checks
            const result = await upgradeCheckEngine(log).evaluate({ platformId, note: { id: note.id, release: note.release, impact: note.impact, check: note.check } })
            items.push(fromResult({ note, result }))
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

function notesOf({ entries }: { entries: ReleaseFeedEntry[] }): ReportNote[] {
    const notes = entries.flatMap((entry) => entry.notes.map((note) => ({ ...note, release: entry.tag })))
    return notes.filter((note, index) => notes.findIndex((other) => other.id === note.id) === index)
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

function fromResult({ note, result }: { note: ReportNote, result: UpgradeCheckResult }): UpgradeReportItem {
    if (result.status === UpgradeCheckStatus.UNSUPPORTED) {
        return { ...review({ note, reason: UpgradeReviewReason.UNSUPPORTED }), runnableFrom: result.runnableFrom, findings: result.findings }
    }
    return { ...itemBase({ note }), status: STATUS_OF_RESULT[result.status], findings: result.findings }
}

function review({ note, reason }: { note: ReportNote, reason: UpgradeReviewReason }): UpgradeReportItem {
    return { ...itemBase({ note }), status: UpgradeReportItemStatus.REVIEW, reviewReason: reason, findings: [] }
}

function itemBase({ note }: { note: ReportNote }): Pick<UpgradeReportItem, 'noteId' | 'release' | 'title' | 'impact' | 'affects'> {
    return { noteId: note.id, release: note.release, title: note.title, ...(isNil(note.impact) ? {} : { impact: note.impact }), ...(isNil(note.affects) ? {} : { affects: note.affects }) }
}

async function runBuiltIn({ builtIn, params }: { builtIn: BuiltInUpgradeCheck, params: BuiltInUpgradeCheckParams }): Promise<UpgradeReportItem[]> {
    const { data, error } = await tryCatch(() => builtIn.run(params))
    if (error === null) {
        return data
    }
    params.log.warn({ error, check: { id: builtIn.id } }, 'Built-in upgrade check failed to run')
    return [{
        noteId: builtIn.id,
        release: params.target,
        title: builtIn.id,
        status: UpgradeReportItemStatus.ERROR,
        findings: [{ noteId: builtIn.id, checkId: builtIn.id, level: UpgradeFindingLevel.ERROR, subject: {}, detail: 'The check failed to run' }],
    }]
}

const MAX_CHECKS_PER_REPORT = 200

const FEED_STALE_AFTER_SECONDS = 24 * 60 * 60

const STATUS_OF_RESULT: Record<Exclude<UpgradeCheckStatus, UpgradeCheckStatus.UNSUPPORTED>, UpgradeReportItemStatus> = {
    [UpgradeCheckStatus.PASS]: UpgradeReportItemStatus.PASS,
    [UpgradeCheckStatus.AFFECTED]: UpgradeReportItemStatus.AFFECTED,
    [UpgradeCheckStatus.ERROR]: UpgradeReportItemStatus.ERROR,
}

type ReportNote = ReleaseNote & {
    release: string
}
