import { apVersionUtil } from '@activepieces/server-utils'
import {
    BreakingChangeImpact,
    FlowAction,
    FlowActionType,
    FlowOperationStatus,
    FlowStatus,
    FlowTrigger,
    FlowTriggerType,
    FlowVersionState,
    ReleaseFeedEntry,
    ReleaseFeedStatus,
    ReleaseKind,
    ReleaseMigrations,
    ReleasePieceMigration,
    UpgradeNoteStatus,
    UpgradeReport,
    UpgradeReportItemStatus,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { pieceUpgradeRegister } from '../../../../src/app/flows/flow-version/piece-upgrade-register'
import { statementTimeoutCheck } from '../../../../src/app/upgrades/built-in/statement-timeout-check'
import { flowVersionWalker } from '../../../../src/app/upgrades/checks/flow-version-walker'
import { createMockFlow, createMockFlowVersion, createMockPieceMetadata } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const feed = vi.hoisted((): FeedState => ({ entries: [], fetchedAt: null, status: 'ok' }))

vi.mock('../../../../src/app/release-feed/release-feed.service', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    releaseFeedService: (): unknown => ({ get: async (): Promise<unknown> => ({ fetchedAt: feed.fetchedAt, status: feed.status, entries: feed.entries }) }),
}))

let app: FastifyInstance | null = null
const running = apVersionUtil.getRunningTag()
const [major, minor] = running.split('.').map(Number)
const tagAt = (offset: number): string => `${major}.${minor + offset}.0`

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    feed.entries = []
    feed.fetchedAt = dayjs().subtract(1, 'hour').toISOString()
    feed.status = ReleaseFeedStatus.OK
})

describe('Built-in upgrade checks', () => {
    it('reports blocking and background migrations per release in (running, target] and names breaking ones', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [
            entry({ tag: running, migrations: { blocking: 9, background: 0, breaking: ['AlreadyRan1700000000000'] } }),
            entry({ tag: `${running}-hotfix.1`, migrations: { blocking: 9, background: 0, breaking: ['AlreadyRan1700000000000'] } }),
            entry({ tag: tagAt(1), migrations: { blocking: 2, background: 1, breaking: [] } }),
            entry({ tag: tagAt(2), migrations: { blocking: 0, background: 0, breaking: [] } }),
            entry({ tag: tagAt(3), migrations: { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] } }),
            entry({ tag: tagAt(4), migrations: { blocking: 5, background: 0, breaking: [] } }),
        ]

        const report = await reportFor({ ctx, target: tagAt(3) })

        const migrations = report.items.filter((item) => item.itemId.startsWith('built-in/migrations/'))
        expect(migrations.map((item) => [item.itemId, item.release, item.status, item.migrations])).toEqual([
            [`built-in/migrations/${tagAt(1)}`, tagAt(1), UpgradeReportItemStatus.PASS, { blocking: 2, background: 1, breaking: [] }],
            [`built-in/migrations/${tagAt(3)}`, tagAt(3), UpgradeReportItemStatus.AFFECTED, { blocking: 1, background: 0, breaking: ['DropLegacyColumn1790000000000'] }],
        ])
        expect(migrations[0]).not.toHaveProperty('backupSuggested')
        expect(migrations[1]).toMatchObject({ backupSuggested: true })
        expect(migrations[1]).not.toHaveProperty('impact')
        expect(migrations[1].findings.map((finding) => [finding.checkId, finding.detail])).toEqual([
            ['built-in/migrations', `Migration DropLegacyColumn1790000000000 cannot be rolled back, so going back to ${running} after it runs needs a database backup taken before the upgrade`],
        ])
    })

    it('adds no built-in items when no release in range runs a migration', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 0, background: 0, breaking: [] } })]

        const report = await reportFor({ ctx, target: tagAt(1) })

        expect(report.items.filter((item) => item.itemId.startsWith('built-in/'))).toEqual([])
    })

    it('rejects a target that is not in the feed instead of showing the built-in items of another release', async () => {
        const ctx = await createTestContext(app!)
        const rc = `${tagAt(1)}-rc.1`
        feed.entries = [entry({ tag: rc, migrations: { blocking: 1, background: 0, breaking: ['DropRcColumn1790000000000'] } })]

        const missing = await ctx.get('/v1/upgrades/report', { target: tagAt(1) })

        expect(missing?.statusCode).toBe(StatusCodes.CONFLICT)
        expect((await reportFor({ ctx, target: rc })).items.map((item) => item.itemId)).toContain(`built-in/migrations/${rc}`)
    })

    it('blocks the upgrade when the role or database sets statement_timeout and the target runs migrations, honouring a more specific override', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 3, background: 1, breaking: [] } })]
        const database = await quotedDatabase()

        const unset = timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
        expect(unset).toMatchObject({ status: UpgradeReportItemStatus.PASS, impact: BreakingChangeImpact.BLOCKS_UPGRADE, release: tagAt(1), findings: [] })

        try {
            await databaseConnection().query('ALTER ROLE CURRENT_USER SET statement_timeout = \'2min\'')
            const onRole = timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
            expect(onRole?.status).toBe(UpgradeReportItemStatus.AFFECTED)
            expect(onRole?.findings).toEqual([expect.objectContaining({ checkId: 'built-in/statement-timeout', impact: BreakingChangeImpact.BLOCKS_UPGRADE })])
            expect(onRole?.findings[0].detail).toBe('statement_timeout is 2min on the role for the app\'s database connection, which runs 3 blocking and 1 background migrations. Postgres cancels any statement that runs longer, so set statement_timeout to 0 for that database role before upgrading')

            await databaseConnection().query(`ALTER ROLE CURRENT_USER IN DATABASE ${database} SET statement_timeout = 0`)
            expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.status).toBe(UpgradeReportItemStatus.PASS)
        }
        finally {
            await resetRoleTimeout({ database })
        }

        expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.status).toBe(UpgradeReportItemStatus.PASS)
    })

    it('sees a role setting reset at once, without reconnecting', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 1, background: 0, breaking: [] } })]
        const database = await quotedDatabase()

        try {
            await databaseConnection().query('ALTER ROLE CURRENT_USER SET statement_timeout = \'30s\'')
            expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.status).toBe(UpgradeReportItemStatus.AFFECTED)
        }
        finally {
            await resetRoleTimeout({ database })
        }

        expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.status).toBe(UpgradeReportItemStatus.PASS)
    })

    it('reads the session, the role setting and the server value in the order a new connection applies them', () => {
        const server = { where: 'on the Postgres server', value: '0' }
        expect(statementTimeoutCheck.pickTimeout({ session: { value: '10s', source: 'client' }, stored: { where: 'on the role', value: '2min' }, server })).toEqual({ where: 'in the connection settings', raw: '10s', ms: 10_000 })
        expect(statementTimeoutCheck.pickTimeout({ session: { value: '0', source: 'default' }, stored: { where: 'on the role', value: '2min' }, server })).toEqual({ where: 'on the role', raw: '2min', ms: 120_000 })
        expect(statementTimeoutCheck.pickTimeout({ session: { value: '30000', source: 'user' }, stored: undefined, server })).toEqual({ where: 'on the Postgres server', raw: '0', ms: 0 })
        expect(statementTimeoutCheck.pickTimeout({ session: { value: '1min', source: 'configuration file' }, stored: undefined, server })).toEqual({ where: 'in the Postgres configuration', raw: '1min', ms: 60_000 })
    })

    it('skips the statement_timeout check when the target runs no migrations', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 0, background: 0, breaking: [] } })]
        const database = await quotedDatabase()

        try {
            await databaseConnection().query('ALTER ROLE CURRENT_USER SET statement_timeout = \'30s\'')
            expect(timeoutItem({ report: await reportFor({ ctx, target: tagAt(1) }) })).toBeUndefined()
        }
        finally {
            await resetRoleTimeout({ database })
        }
    })

    it('lists the steps a release in (running, target] moves to another piece version, grouped by piece, and blocks on a target missing from the catalogue', async () => {
        const ctx = await createTestContext(app!)
        await databaseConnection().getRepository('piece_metadata').save([
            createMockPieceMetadata({ name: DRIVE, version: '0.7.9', displayName: 'Google Drive' }),
            createMockPieceMetadata({ name: DRIVE, version: '0.7.10', displayName: 'Google Drive' }),
            createMockPieceMetadata({ name: JIRA, version: '1.1.0', displayName: 'Jira Cloud' }),
        ])
        const both = await saveFlow({ projectId: ctx.project.id, name: 'Invoices', published: pieceTrigger({ piece: DRIVE, version: '0.7.9', next: pieceAction({ name: 'step_1', piece: DRIVE, version: '0.7.9' }) }), draft: pieceTrigger({ piece: DRIVE, version: '0.7.9', next: pieceAction({ name: 'step_1', piece: DRIVE, version: '0.7.9' }) }) })
        const draftOnly = await saveFlow({ projectId: ctx.project.id, name: 'Tickets', draft: pieceTrigger({ piece: SLACK, version: '0.9.0', next: pieceAction({ name: 'step_1', piece: JIRA, version: '1.1.0', next: pieceAction({ name: 'step_2', piece: DRIVE, version: '0.7.10' }) }) }) })
        await saveFlow({ projectId: ctx.project.id, name: 'Being deleted', operationStatus: FlowOperationStatus.DELETING, draft: pieceTrigger({ piece: DRIVE, version: '0.7.9' }) })
        feed.entries = [
            entry({ tag: tagAt(1), pieceMigrations: [{ piece: DRIVE, from: '>=0.7.0 <0.7.10', to: '0.7.10' }] }),
            entry({ tag: tagAt(2), pieceMigrations: [{ piece: JIRA, from: '1.1.0', to: '1.2.0' }] }),
        ]

        const first = pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
        expect(first).toMatchObject({ status: UpgradeReportItemStatus.AFFECTED, impact: BreakingChangeImpact.BEHAVIOR_CHANGES, release: tagAt(1), title: 'Piece migrations: 2 steps move to newer piece versions' })
        expect(first?.pieceMoves).toEqual({ stepCount: 2, flowCount: 1, groups: [{
            piece: DRIVE,
            pieceDisplayName: 'Google Drive',
            from: '0.7.9',
            to: '0.7.10',
            release: tagAt(1),
            targetInCatalogue: true,
            stepCount: 2,
            flowCount: 1,
            steps: [
                { flowId: both, flowName: 'Invoices', projectId: ctx.project.id, stepName: 'step_1', stepDisplayName: 'step_1 step', states: ['published', 'draft'] },
                { flowId: both, flowName: 'Invoices', projectId: ctx.project.id, stepName: 'trigger', stepDisplayName: 'trigger step', states: ['published', 'draft'] },
            ],
        }] })
        expect(first?.findings.map((finding) => [finding.impact, finding.subject, finding.detail])).toEqual([
            [BreakingChangeImpact.BEHAVIOR_CHANGES, { pieceName: DRIVE }, '2 steps in 1 flow move from Google Drive 0.7.9 to 0.7.10'],
        ])

        const blocked = pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(2) }) })
        expect(blocked).toMatchObject({ status: UpgradeReportItemStatus.AFFECTED, impact: BreakingChangeImpact.BLOCKS_UPGRADE, release: tagAt(2), title: 'Piece migrations: 3 steps move to newer piece versions' })
        expect(blocked?.pieceMoves).toMatchObject({ stepCount: 3, flowCount: 2 })
        expect(blocked?.pieceMoves?.groups.map((group) => [group.piece, group.from, group.to, group.release, group.targetInCatalogue, group.stepCount, group.flowCount])).toEqual([
            [JIRA, '1.1.0', '1.2.0', tagAt(2), false, 1, 1],
            [DRIVE, '0.7.9', '0.7.10', tagAt(1), true, 2, 1],
        ])
        expect(blocked?.pieceMoves?.groups[0].steps).toEqual([{ flowId: draftOnly, flowName: 'Tickets', projectId: ctx.project.id, stepName: 'step_1', stepDisplayName: 'step_1 step', states: ['draft'] }])
        expect(blocked?.findings[0]).toMatchObject({ impact: BreakingChangeImpact.BLOCKS_UPGRADE, detail: '1 step in 1 flow move from Jira Cloud 1.1.0 to 1.2.0, which is not in this instance\'s piece catalogue, so run piece sync before upgrading' })
    })

    it('marks the piece migrations item done, keeps it through a re-check, and reopens it when another piece move matches', async () => {
        const ctx = await createTestContext(app!)
        await saveFlow({ projectId: ctx.project.id, name: 'Invoices', draft: pieceTrigger({ piece: DRIVE, version: '0.7.9' }) })
        await saveFlow({ projectId: ctx.project.id, name: 'Tickets', draft: pieceTrigger({ piece: JIRA, version: '1.1.0' }) })
        feed.entries = [entry({ tag: tagAt(1), pieceMigrations: [{ piece: DRIVE, from: '0.7.9', to: '0.7.10' }] })]
        await reportFor({ ctx, target: tagAt(1) })

        const marked = await ctx.post(`/v1/upgrades/notes/${encodeURIComponent('built-in/piece-migrations')}/status`, { status: UpgradeNoteStatus.DONE })

        expect(marked?.statusCode).toBe(StatusCodes.OK)
        expect(marked?.json()).toMatchObject({ noteId: 'built-in/piece-migrations', status: UpgradeNoteStatus.DONE, matchCountAtChange: 1 })
        expect(pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.noteStatus?.status).toBe(UpgradeNoteStatus.DONE)

        feed.entries = [entry({ tag: tagAt(1), pieceMigrations: [{ piece: DRIVE, from: '0.7.9', to: '0.7.10' }, { piece: JIRA, from: '1.1.0', to: '1.2.0' }] })]

        expect(pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })?.noteStatus).toBeUndefined()
    })

    it('passes when the moves in range match no step, and adds no item when no release in range moves a piece', async () => {
        const ctx = await createTestContext(app!)
        await saveFlow({ projectId: ctx.project.id, name: 'Invoices', draft: pieceTrigger({ piece: DRIVE, version: '0.7.10' }) })
        feed.entries = [entry({ tag: tagAt(1) }), entry({ tag: tagAt(2), pieceMigrations: [{ piece: DRIVE, from: '0.7.9', to: '0.7.10' }] })]

        expect(pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })).toBeUndefined()
        expect(pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(2) }) })).toMatchObject({ status: UpgradeReportItemStatus.PASS, pieceMoves: { stepCount: 0, flowCount: 0, groups: [] }, findings: [] })
    })

    it('counts a step once when its published and draft versions start from different versions', async () => {
        const ctx = await createTestContext(app!)
        await databaseConnection().getRepository('piece_metadata').save(createMockPieceMetadata({ name: DRIVE, version: '0.7.10', displayName: 'Google Drive' }))
        const flowId = await saveFlow({
            projectId: ctx.project.id,
            name: 'Invoices',
            published: pieceTrigger({ piece: SLACK, version: '0.9.0', next: pieceAction({ name: 'step_1', piece: DRIVE, version: '0.7.8' }) }),
            draft: pieceTrigger({ piece: SLACK, version: '0.9.0', next: pieceAction({ name: 'step_1', piece: DRIVE, version: '0.7.9' }) }),
        })
        feed.entries = [entry({ tag: tagAt(1), pieceMigrations: [{ piece: DRIVE, from: '>=0.7.0 <0.7.10', to: '0.7.10' }] })]

        const item = pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })

        expect(item?.title).toBe('Piece migrations: 1 step moves to a newer piece version')
        expect(item?.pieceMoves).toMatchObject({ stepCount: 1, flowCount: 1 })
        expect(item?.pieceMoves?.groups.map((group) => [group.from, group.to, group.stepCount, group.steps.map((step) => [step.flowId, step.stepName, step.states])])).toEqual([
            ['0.7.8', '0.7.10', 1, [[flowId, 'step_1', ['published', 'draft']]]],
        ])
    })

    it('reads each step at the version the running release\'s own flow migrations move it to', async () => {
        const ctx = await createTestContext(app!)
        vi.spyOn(pieceUpgradeRegister, 'lookup').mockImplementation(async ({ pieceName, pieceVersion }) =>
            pieceName === DRIVE && pieceVersion === '0.7.5' ? { target: '0.7.9' } : undefined)
        await databaseConnection().getRepository('piece_metadata').save(createMockPieceMetadata({ name: DRIVE, version: '0.7.10', displayName: 'Google Drive' }))
        const flow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.DISABLED })
        await databaseConnection().getRepository('flow').save(flow)
        await databaseConnection().getRepository('flow_version').save({
            ...createMockFlowVersion({ flowId: flow.id, displayName: 'Invoices', state: FlowVersionState.DRAFT, trigger: pieceTrigger({ piece: SLACK, version: '0.9.0', next: pieceAction({ name: 'step_1', piece: DRIVE, version: '0.7.5' }) }) }),
            schemaVersion: '23',
        })
        feed.entries = [entry({ tag: tagAt(1), pieceMigrations: [{ piece: DRIVE, from: '0.7.9', to: '0.7.10' }] })]

        const item = pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
        vi.restoreAllMocks()

        expect(item?.pieceMoves?.groups.map((group) => [group.from, group.to, group.stepCount])).toEqual([['0.7.9', '0.7.10', 1]])
    })

    it('scans the flow versions once for every target in a report', async () => {
        const ctx = await createTestContext(app!)
        await saveFlow({ projectId: ctx.project.id, name: 'Invoices', draft: pieceTrigger({ piece: JIRA, version: '1.1.0', next: pieceAction({ name: 'step_1', piece: DRIVE, version: '0.7.9' }) }) })
        feed.entries = [
            entry({ tag: tagAt(1), pieceMigrations: [{ piece: DRIVE, from: '0.7.9', to: '0.7.10' }] }),
            entry({ tag: tagAt(2), pieceMigrations: [{ piece: JIRA, from: '1.1.0', to: '1.2.0' }] }),
        ]
        const walk = vi.spyOn(flowVersionWalker, 'walk')

        const first = pieceMigrationsItem({ report: await reportFor({ ctx, target: tagAt(1) }) })
        const response = await ctx.get('/v1/upgrades/report', { target: tagAt(2) })
        const second = pieceMigrationsItem({ report: UpgradeReport.parse(response?.json()) })
        const walks = walk.mock.calls.length
        vi.restoreAllMocks()

        expect(walks).toBe(1)
        expect(first?.pieceMoves?.groups.map((group) => group.piece)).toEqual([DRIVE])
        expect(second?.pieceMoves?.groups.map((group) => group.piece).sort()).toEqual([DRIVE, JIRA].sort())
    })

    it('marks the feed stale when the last good fetch is older than 24 h, with its age and state', async () => {
        const ctx = await createTestContext(app!)
        feed.entries = [entry({ tag: tagAt(1), migrations: { blocking: 0, background: 0, breaking: [] } })]
        feed.fetchedAt = dayjs().subtract(25, 'hour').toISOString()
        feed.status = ReleaseFeedStatus.UNREACHABLE

        const stale = await reportFor({ ctx, target: tagAt(1) })

        expect(stale.feedStatus).toBe(ReleaseFeedStatus.UNREACHABLE)
        expect(stale.feedFreshness).toMatchObject({ fetchedAt: feed.fetchedAt, stale: true })
        expect(stale.feedFreshness.ageSeconds).toBeGreaterThanOrEqual(25 * 60 * 60)

        feed.fetchedAt = dayjs().subtract(23, 'hour').toISOString()
        feed.status = ReleaseFeedStatus.SIGNATURE_INVALID
        const recent = await reportFor({ ctx, target: tagAt(1) })
        expect(recent.feedStatus).toBe(ReleaseFeedStatus.SIGNATURE_INVALID)
        expect(recent.feedFreshness.stale).toBe(false)

        feed.fetchedAt = null
        feed.status = ReleaseFeedStatus.UNREACHABLE
        expect((await reportFor({ ctx, target: tagAt(1) })).feedFreshness).toEqual({ fetchedAt: null, ageSeconds: null, stale: true })
    })
})

async function reportFor({ ctx, target }: { ctx: TestContext, target: string }): Promise<UpgradeReport> {
    await databaseConnection().getRepository('upgrade_check_run').delete({ platformId: ctx.platform.id })
    const response = await ctx.get('/v1/upgrades/report', { target })
    expect(response?.statusCode).toBe(StatusCodes.OK)
    return UpgradeReport.parse(response?.json())
}

async function quotedDatabase(): Promise<string> {
    const rows: { database: string }[] = await databaseConnection().query('SELECT quote_ident(current_database()) AS "database"')
    return rows[0].database
}

async function resetRoleTimeout({ database }: { database: string }): Promise<void> {
    await databaseConnection().query('ALTER ROLE CURRENT_USER RESET statement_timeout')
    await databaseConnection().query(`ALTER ROLE CURRENT_USER IN DATABASE ${database} RESET statement_timeout`)
}

function timeoutItem({ report }: { report: UpgradeReport }): UpgradeReport['items'][number] | undefined {
    return report.items.find((item) => item.itemId === 'built-in/statement-timeout')
}

function pieceMigrationsItem({ report }: { report: UpgradeReport }): UpgradeReport['items'][number] | undefined {
    return report.items.find((item) => item.itemId === 'built-in/piece-migrations')
}

async function saveFlow({ projectId, name, published, draft, operationStatus = FlowOperationStatus.NONE }: { projectId: string, name: string, published?: FlowTrigger, draft?: FlowTrigger, operationStatus?: FlowOperationStatus }): Promise<string> {
    const flow = createMockFlow({ projectId, status: FlowStatus.DISABLED, operationStatus })
    await databaseConnection().getRepository('flow').save(flow)
    if (published !== undefined) {
        const version = createMockFlowVersion({ flowId: flow.id, displayName: name, trigger: published, state: FlowVersionState.LOCKED, created: dayjs().subtract(1, 'hour').toISOString() })
        await databaseConnection().getRepository('flow_version').save(version)
        await databaseConnection().getRepository('flow').update(flow.id, { publishedVersionId: version.id })
    }
    if (draft !== undefined) {
        await databaseConnection().getRepository('flow_version').save(createMockFlowVersion({ flowId: flow.id, displayName: name, trigger: draft, state: FlowVersionState.DRAFT, created: dayjs().toISOString() }))
    }
    return flow.id
}

function pieceTrigger({ piece, version, next }: { piece: string, version: string, next?: FlowAction }): FlowTrigger {
    return {
        type: FlowTriggerType.PIECE,
        name: 'trigger',
        displayName: 'trigger step',
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { pieceName: piece, pieceVersion: version, triggerName: 'new_item', input: {}, propertySettings: {} },
        nextAction: next,
    }
}

function pieceAction({ name, piece, version, next }: { name: string, piece: string, version: string, next?: FlowAction }): FlowAction {
    return {
        type: FlowActionType.PIECE,
        name,
        displayName: `${name} step`,
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { pieceName: piece, pieceVersion: version, actionName: 'do_it', input: {}, propertySettings: {} },
        nextAction: next,
    }
}

function entry({ tag, migrations = NO_MIGRATIONS, pieceMigrations = [] }: { tag: string, migrations?: ReleaseMigrations, pieceMigrations?: ReleasePieceMigration[] }): ReleaseFeedEntry {
    return {
        tag,
        kind: kindOf({ tag }),
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-12-01T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations,
        breakingChanges: [],
        pieceMigrations,
        supportedUntil: null,
    }
}

function kindOf({ tag }: { tag: string }): ReleaseKind {
    if (tag.includes('-hotfix.')) {
        return ReleaseKind.HOTFIX
    }
    return tag.includes('-rc.') ? ReleaseKind.RC : ReleaseKind.MINOR
}

const NO_MIGRATIONS: ReleaseMigrations = { blocking: 0, background: 0, breaking: [] }
const DRIVE = '@activepieces/piece-google-drive'
const JIRA = '@activepieces/piece-jira-cloud'
const SLACK = '@activepieces/piece-slack'

type FeedState = {
    entries: ReleaseFeedEntry[]
    fetchedAt: string | null
    status: string
}
