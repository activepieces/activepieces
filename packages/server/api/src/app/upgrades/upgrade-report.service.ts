import { isNil, tryCatch } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import {
    ReleaseFeedEntry,
    ReleaseKind,
    ReleaseNote,
    releaseVersion,
    upgradeBuiltInNoteId,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    UpgradeFeedFreshness,
    UpgradeFindingLevel,
    UpgradeNoteStatusRecord,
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
import { upgradeNoteStatusService } from './store/upgrade-note-status.service'

export const upgradeReportService = (log: FastifyBaseLogger) => ({
    async get({ platformId, target: requestedTarget, refresh = false }: { platformId: string, target?: string, refresh?: boolean }): Promise<UpgradeReport> {
        const feed = await releaseFeedService(log).get({ force: refresh })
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
        const statuses = new Map((await upgradeNoteStatusService(log).list({ platformId })).map((status) => [status.noteId, status]))
        const databaseChanges = statuses.get(upgradeBuiltInNoteId.databaseChanges({ target }))
        const stored = new Map(run.results.notes.map((item) => [noteKey({ note: { id: item.noteId, release: item.release } }), item]))
        const notes = notesOf({ entries: entriesBetween({ entries: feed.entries, running: runningTag, target }) })
        const items = [
            ...notes.flatMap((note) => {
                const item = stored.get(noteKey({ note }))
                return isNil(item) ? [] : [{ ...item, ...itemBase({ note }), body: note.body }]
            }),
            ...builtInsFor({ results: run.results, target }),
        ].map((item) => withStatus({ item, status: statuses.get(item.noteId) ?? (upgradeBuiltInNoteId.isMigrations({ noteId: item.noteId }) ? databaseChanges : undefined) }))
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
    const notes = scopes.flatMap((scope) => notesOf({ entries: scope }))
    const items: UpgradeReportItem[] = []
    const evaluated = new Map<string, UpgradeReportItem>()
    let checksRun = 0
    for (const note of notes.filter((candidate, index) => notes.findIndex((other) => noteKey({ note: other }) === noteKey({ note: candidate })) === index)) {
        const same = evaluated.get(`${note.id} ${JSON.stringify(note.check ?? null)}`)
        if (!isNil(same)) {
            items.push({ ...same, ...itemBase({ note }) })
            continue
        }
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
        const item = fromResult({ note, result })
        if (result.status !== UpgradeCheckStatus.UNSUPPORTED) {
            evaluated.set(`${note.id} ${JSON.stringify(note.check)}`, item)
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
    return { notes: keepPrevious({ items, previous: previous?.notes }), builtIns }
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
            notes: entry.notes.map((note) => ({ id: note.id, title: note.title })),
        }))
}

function keepPrevious({ items, previous }: { items: UpgradeReportItem[], previous: UpgradeReportItem[] | undefined }): UpgradeReportItem[] {
    return items.map((item) => item.status !== UpgradeReportItemStatus.ERROR ? item : previous?.find((kept) => kept.noteId === item.noteId && kept.release === item.release && kept.status !== UpgradeReportItemStatus.ERROR) ?? item)
}

function withStatus({ item, status }: { item: UpgradeReportItem, status: UpgradeNoteStatusRecord | undefined }): UpgradeReportItem {
    return isNil(status) ? item : { ...item, noteStatus: status }
}

function noteKey({ note }: { note: { id: string, release: string } }): string {
    return `${note.release} ${note.id}`
}

function builtInsFor({ results, target }: { results: UpgradeCheckRunResults, target: string }): UpgradeReportItem[] {
    const candidates = results.builtIns.filter((builtIn) => releaseVersion.compare({ a: builtIn.target, b: target }) <= 0)
    return (candidates.find((builtIn) => builtIn.target === target) ?? candidates.at(-1))?.items ?? []
}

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

type RunChecksParams = {
    platformId: string
    runningTag: string
    entries: ReleaseFeedEntry[]
    previous: UpgradeCheckRunResults | null
    log: FastifyBaseLogger
}
