import { isNil, tryCatch } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import {
    ReleaseFeedEntry,
    ReleaseKind,
    ReleaseNote,
    releaseVersion,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    UpgradeFindingLevel,
    UpgradeReport,
    UpgradeReportItem,
    UpgradeReportItemStatus,
    UpgradeReviewReason,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { releaseFeedService } from '../release-feed/release-feed.service'
import { BUILT_IN_UPGRADE_CHECKS, BuiltInUpgradeCheck } from './built-in-checks'
import { upgradeCheckEngine } from './checks/upgrade-check-engine'
import { installMethod } from './install-method'

export const upgradeReportService = (log: FastifyBaseLogger) => ({
    async get({ platformId, target }: { platformId: string, target: string }): Promise<UpgradeReport> {
        const feed = await releaseFeedService(log).get()
        const runningTag = apVersionUtil.getRunningTag()
        const notes = notesBetween({ entries: feed.entries, running: runningTag, target })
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
            items.push(...await runBuiltIn({ builtIn, platformId, runningTag, target, log }))
        }
        return { runningTag, target, installMethod: installMethod.detect({ env: process.env }), feedStatus: feed.status, items }
    },
})

function notesBetween({ entries, running, target }: { entries: ReleaseFeedEntry[], running: string, target: string }): ReportNote[] {
    const inRange = entries
        .filter((entry) => releaseVersion.compare({ a: entry.tag, b: running }) > 0 && releaseVersion.compare({ a: entry.tag, b: target }) <= 0)
        .filter((entry) => entry.kind !== ReleaseKind.RC || entry.tag === target)
        .sort((a, b) => releaseVersion.compare({ a: a.tag, b: b.tag }))
    const notes = inRange.flatMap((entry) => entry.notes.map((note) => ({ ...note, release: entry.tag })))
    return notes.filter((note, index) => notes.findIndex((other) => other.id === note.id) === index)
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
    return {
        noteId: note.id,
        release: note.release,
        title: note.title,
        ...(isNil(note.impact) ? {} : { impact: note.impact }),
        ...(isNil(note.affects) ? {} : { affects: note.affects }),
    }
}

async function runBuiltIn({ builtIn, platformId, runningTag, target, log }: { builtIn: BuiltInUpgradeCheck, platformId: string, runningTag: string, target: string, log: FastifyBaseLogger }): Promise<UpgradeReportItem[]> {
    const { data, error } = await tryCatch(() => builtIn.run({ platformId, runningTag, target, log }))
    if (error === null) {
        return data
    }
    log.warn({ error, check: { id: builtIn.id } }, 'Built-in upgrade check failed to run')
    return [{
        noteId: builtIn.id,
        release: target,
        title: builtIn.id,
        status: UpgradeReportItemStatus.ERROR,
        findings: [{ noteId: builtIn.id, checkId: builtIn.id, level: UpgradeFindingLevel.ERROR, subject: {}, detail: 'The check failed to run' }],
    }]
}

const MAX_CHECKS_PER_REPORT = 200

const STATUS_OF_RESULT: Record<Exclude<UpgradeCheckStatus, UpgradeCheckStatus.UNSUPPORTED>, UpgradeReportItemStatus> = {
    [UpgradeCheckStatus.PASS]: UpgradeReportItemStatus.PASS,
    [UpgradeCheckStatus.AFFECTED]: UpgradeReportItemStatus.AFFECTED,
    [UpgradeCheckStatus.ERROR]: UpgradeReportItemStatus.ERROR,
}

type ReportNote = ReleaseNote & {
    release: string
}
