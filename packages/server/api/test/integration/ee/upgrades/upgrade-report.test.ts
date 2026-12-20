import { FlowActionType, FlowTrigger, FlowTriggerType } from '@activepieces/core-execution'
import { apId } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import {
    BreakingChange,
    BreakingChangeEdition,
    BreakingChangeImpact,
    BreakingChangeInstallMethod,
    FlowStatus,
    FlowVersionState,
    McpServerType,
    PlatformRole,
    PrincipalType,
    ReleaseFeedEntry,
    ReleaseKind,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    UpgradeFindingLevel,
    UpgradeInstallMethod,
    UpgradeReport,
    UpgradeReportItemStatus,
    UpgradeReviewReason,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { rowsCheck } from '../../../../src/app/upgrades/checks/rows-check'
import { upgradeCheckEngine } from '../../../../src/app/upgrades/checks/upgrade-check-engine'
import { generateMockToken } from '../../../helpers/auth'
import { createMockConnection, createMockFlow, createMockFlowVersion, createMockProject, mockAndSaveBasicSetup, mockBasicUser } from '../../../helpers/mocks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const feed = vi.hoisted(() => ({ entries: new Array<unknown>() }))

vi.mock('../../../../src/app/release-feed/release-feed.service', async (importOriginal) => ({
    ...await importOriginal<Record<string, unknown>>(),
    releaseFeedService: (): unknown => ({ get: async (): Promise<unknown> => ({ fetchedAt: '2026-12-04T00:00:00.000Z', status: 'ok', entries: feed.entries }) }),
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

afterEach(() => {
    feed.entries = []
    vi.unstubAllEnvs()
})

describe('Upgrade checks part 2', () => {
    describe('rows', () => {
        it('counts rows on the caller platform only and returns subject ids, never values', async () => {
            const { platformId, projectId, ownerId } = await setupPlatform()
            const other = await setupPlatform()
            const slackA = createMockConnection({ platformId, pieceName: SLACK }, ownerId)
            const slackB = createMockConnection({ platformId, pieceName: SLACK }, ownerId)
            const gmail = createMockConnection({ platformId, pieceName: GMAIL }, ownerId)
            const otherSlack = createMockConnection({ platformId: other.platformId, pieceName: SLACK }, other.ownerId)
            await databaseConnection().getRepository('app_connection').save([slackA, slackB, gmail, otherSlack])
            const bySlack = { kind: 'rows', entity: 'app_connection', where: [{ op: 'eq', column: 'pieceName', value: SLACK }], subject: { field: 'connectionId', column: 'id' } }

            const affected = await evaluate({ platformId, check: { ...bySlack, min: 1 } })
            expect(affected.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(affected.findings.map((finding) => finding.subject.connectionId).sort()).toEqual([slackA.id, slackB.id].sort())
            expect(affected.findings.every((finding) => finding.detail === '2 app_connection rows match this check')).toBe(true)
            expect((await evaluate({ platformId, check: { ...bySlack, min: 3 } })).status).toBe(UpgradeCheckStatus.PASS)
            expect((await evaluate({ platformId, check: { ...bySlack, where: [{ op: 'in', column: 'pieceName', values: [SLACK, GMAIL] }], min: 3 } })).status).toBe(UpgradeCheckStatus.AFFECTED)

            const euFlow = createMockFlow({ projectId, status: FlowStatus.DISABLED })
            const otherEuFlow = createMockFlow({ projectId: other.projectId, status: FlowStatus.DISABLED })
            await databaseConnection().getRepository('flow').save([{ ...euFlow, metadata: { region: 'eu' } }, { ...otherEuFlow, metadata: { region: 'eu' } }, createMockFlow({ projectId, status: FlowStatus.DISABLED })])
            const byRegion = await evaluate({ platformId, check: { kind: 'rows', entity: 'flow', where: [{ op: 'eq', column: 'metadata', path: ['region'], value: 'eu' }], min: 1, subject: { field: 'flowId', column: 'id' } } })
            expect(byRegion.findings.map((finding) => finding.subject)).toEqual([{ flowId: euFlow.id }])

            const byName = { kind: 'rows', entity: 'project', where: [{ op: 'eq', column: 'displayName', value: 'Removed project' }], min: 1, subject: { field: 'flowId', column: 'id' } }
            const removed = createMockProject({ platformId, ownerId, displayName: 'Removed project' })
            await databaseConnection().getRepository('project').save(removed)
            expect((await evaluate({ platformId, check: byName })).status).toBe(UpgradeCheckStatus.AFFECTED)
            await databaseConnection().getRepository('project').update(removed.id, { deleted: dayjs().toISOString() })
            expect((await evaluate({ platformId, check: byName })).status).toBe(UpgradeCheckStatus.PASS)
        })

        it('refuses excluded entities and secret columns, and reports unknown columns as unsupported', async () => {
            const { platformId } = await setupPlatform()
            const rows = { kind: 'rows', min: 1, subject: { field: 'connectionId', column: 'id' } }

            const excluded = await evaluate({ platformId, check: { ...rows, entity: 'user_identity', where: [] } })
            expect(excluded.status).toBe(UpgradeCheckStatus.ERROR)
            expect(excluded.findings[0].detail).toContain('excluded from rows checks (personal-data)')

            const secret = await evaluate({ platformId, check: { ...rows, entity: 'app_connection', where: [{ op: 'notNull', column: 'value' }] } })
            expect(secret.status).toBe(UpgradeCheckStatus.ERROR)
            expect(secret.findings[0].detail).toContain('"app_connection.value" is secret')

            const unknown = await evaluate({ platformId, check: { ...rows, entity: 'app_connection', where: [{ op: 'eq', column: 'addedInAFutureRelease', value: 1 }] } })
            expect(unknown.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
        })

        it('counts rows with no platformId through their project, and never another platform\'s', async () => {
            const { platformId, projectId } = await setupPlatform()
            const other = await setupPlatform()
            const projectServer = mcpServer({ platformId: null, projectId, type: McpServerType.PROJECT })
            const platformServer = mcpServer({ platformId, projectId: null, type: McpServerType.PLATFORM })
            const otherServer = mcpServer({ platformId: null, projectId: other.projectId, type: McpServerType.PROJECT })
            await databaseConnection().getRepository('mcp_server').save([projectServer, platformServer, otherServer])

            const result = await evaluate({ platformId, check: { kind: 'rows', entity: 'mcp_server', where: [], min: 1, subject: { field: 'connectionId', column: 'id' } } })

            const ids = result.findings.map((finding) => finding.subject.connectionId)
            expect(ids).toEqual(expect.arrayContaining([projectServer.id, platformServer.id]))
            expect(ids).not.toContain(otherServer.id)
        })

        it('skips rows of a deleted project even when they carry the platformId', async () => {
            const { platformId, projectId, ownerId } = await setupPlatform()
            const removed = createMockProject({ platformId, ownerId })
            await databaseConnection().getRepository('project').save(removed)
            const live = variable({ platformId, projectId })
            const inRemoved = variable({ platformId, projectId: removed.id })
            await databaseConnection().getRepository('variable').save([live, inRemoved])
            await databaseConnection().getRepository('project').update(removed.id, { deleted: dayjs().toISOString() })

            const result = await evaluate({ platformId, check: { kind: 'rows', entity: 'variable', where: [{ op: 'eq', column: 'name', value: VARIABLE_NAME }], min: 1, subject: { field: 'connectionId', column: 'id' } } })

            expect(result.findings.map((finding) => finding.subject.connectionId)).toEqual([live.id])
            expect(result.findings[0].detail).toBe('1 variable row matches this check')
        })

        it('reports the projects of matching rows, skipping deleted projects and other platforms, and refuses a projectId subject on an entity without projectId', async () => {
            const { platformId, projectId, ownerId } = await setupPlatform()
            const other = await setupPlatform()
            const second = createMockProject({ platformId, ownerId })
            const removed = createMockProject({ platformId, ownerId })
            await databaseConnection().getRepository('project').save([second, removed])
            const flowIn = (project: string): Record<string, unknown> => ({ ...createMockFlow({ projectId: project, status: FlowStatus.DISABLED }), metadata: { region: 'apac' } })
            await databaseConnection().getRepository('flow').save([flowIn(projectId), flowIn(projectId), flowIn(second.id), flowIn(removed.id), flowIn(other.projectId)])
            await databaseConnection().getRepository('project').update(removed.id, { deleted: dayjs().toISOString() })

            const result = await evaluate({ platformId, check: { kind: 'rows', entity: 'flow', where: [{ op: 'eq', column: 'metadata', path: ['region'], value: 'apac' }], min: 1, subject: { field: 'projectId', column: 'projectId' } } })

            expect(result.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(result.findings.map((finding) => finding.subject.projectId).sort()).toEqual([projectId, second.id].sort())
            expect(result.findings[0].detail).toBe('3 flow rows match this check')

            const noProject = await evaluate({ platformId, check: { kind: 'rows', entity: 'app_connection', where: [], min: 1, subject: { field: 'projectId', column: 'projectId' } } })
            expect(noProject.status).toBe(UpgradeCheckStatus.ERROR)
            expect(noProject.findings[0].detail).toContain('has no projectId column')
        })

        it('runs in a read-only transaction with a 5 s statement timeout', async () => {
            const { platformId, ownerId } = await setupPlatform()
            const connection = createMockConnection({ platformId, pieceName: SLACK, displayName: 'before' }, ownerId)
            await databaseConnection().getRepository('app_connection').save(connection)

            const timeout = await rowsCheck.readOnly({ fn: async (manager) => {
                const rows: { statement_timeout: string }[] = await manager.query('SHOW statement_timeout')
                return rows[0].statement_timeout
            } })
            expect(timeout).toBe('5s')

            await expect(rowsCheck.readOnly({ fn: (manager) => manager.query('UPDATE "app_connection" SET "displayName" = $1 WHERE "id" = $2', ['after', connection.id]) })).rejects.toThrow(/read-only/)
            expect(await databaseConnection().getRepository('app_connection').findOneByOrFail({ id: connection.id })).toMatchObject({ displayName: 'before' })
        })
    })

    describe('infra', () => {
        it('compares Postgres, Redis, pgvector and Node versions with a floor', async () => {
            const { platformId } = await setupPlatform()
            for (const component of ['postgres', 'redis', 'node']) {
                expect((await evaluate({ platformId, check: { kind: 'infra', probe: 'version', component, min: '1.0.0' } })).status).toBe(UpgradeCheckStatus.PASS)
                const tooOld = await evaluate({ platformId, check: { kind: 'infra', probe: 'version', component, min: '999.0.0' } })
                expect(tooOld.status).toBe(UpgradeCheckStatus.AFFECTED)
                expect(tooOld.findings[0].detail).toContain('is older than 999.0.0')
            }
            const pgvector = await evaluate({ platformId, check: { kind: 'infra', probe: 'version', component: 'pgvector', min: '999.0.0' } })
            expect(pgvector.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(pgvector.findings[0].detail).toMatch(/pgvector (is not available|\S+ is older than)/)
        })

        it('reads a named Postgres setting and probes privileges without changing anything', async () => {
            const { platformId } = await setupPlatform()
            const setting = await evaluate({ platformId, check: { kind: 'infra', probe: 'setting', setting: 'statement_timeout', op: 'gte', value: 0 } })
            expect(setting.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(setting.findings[0].detail).toMatch(/^Postgres setting statement_timeout is \d+$/)
            expect((await evaluate({ platformId, check: { kind: 'infra', probe: 'setting', setting: 'statement_timeout', op: 'in', values: ['not-a-value'] } })).status).toBe(UpgradeCheckStatus.PASS)
            const connectionTimeout: { value: string }[] = await databaseConnection().query('SELECT setting AS "value" FROM pg_settings WHERE name = $1', ['statement_timeout'])
            expect((await evaluate({ platformId, check: { kind: 'infra', probe: 'setting', setting: 'statement_timeout', op: 'in', values: [connectionTimeout[0].value] } })).status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(connectionTimeout[0].value).not.toBe('5000')
            expect((await evaluate({ platformId, check: { kind: 'infra', probe: 'setting', setting: 'ap_not_a_setting', op: 'notIn', values: ['x'] } })).status).toBe(UpgradeCheckStatus.PASS)

            const extensionsBefore = await databaseConnection().query('SELECT count(*)::int AS "count" FROM pg_extension')
            expect((await evaluate({ platformId, check: { kind: 'infra', probe: 'privilege', privilege: 'create_index_concurrently' } })).status).toBe(UpgradeCheckStatus.PASS)
            expect(await databaseConnection().query('SELECT count(*)::int AS "count" FROM pg_extension')).toEqual(extensionsBefore)
        })
    })

    describe('GET /v1/upgrades/report', () => {
        it('evaluates every breaking change in (running, target], returns the rest as review and carries the install method', async () => {
            const ctx = await createTestContext(app!)
            for (const name of ENV_MARKERS) {
                vi.stubEnv(name, undefined)
            }
            vi.stubEnv('AP_INSTALL_METHOD', 'compose')
            vi.stubEnv(TEST_ENV, 'on')
            feed.entries = [
                entry({ tag: running, breakingChanges: [breakingChange({ id: 'already-running', check: envPresent })] }),
                entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'no-check' }), breakingChange({ id: 'env-set', check: envPresent }), breakingChange({ id: 'future-kind', check: { schemaVersion: 1, kind: 'egress', host: 'example.com' } })] }),
                entry({ tag: `${tagAt(2)}-rc.1`, kind: ReleaseKind.RC, breakingChanges: [breakingChange({ id: 'rc-only', check: envPresent })] }),
                entry({ tag: tagAt(2), breakingChanges: [breakingChange({ id: 'excluded-entity', check: { schemaVersion: 1, kind: 'rows', entity: 'user_identity', where: [], min: 1, subject: { field: 'connectionId', column: 'id' } } }), breakingChange({ id: 'no-connections', check: { schemaVersion: 1, kind: 'connections', pieceName: SLACK } })] }),
                entry({ tag: tagAt(3), breakingChanges: [breakingChange({ id: 'after-target', check: envPresent })] }),
            ]

            const response = await ctx.get('/v1/upgrades/report', { target: tagAt(2) })

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const report = UpgradeReport.parse(response?.json())
            expect(report).toMatchObject({ runningTag: running, target: tagAt(2), installMethod: UpgradeInstallMethod.COMPOSE, feedStatus: 'ok' })
            expect(report.items.map((item) => [item.itemId, item.release, item.status, item.reviewReason])).toEqual([
                ['no-check', tagAt(1), UpgradeReportItemStatus.REVIEW, UpgradeReviewReason.NO_CHECK],
                ['env-set', tagAt(1), UpgradeReportItemStatus.AFFECTED, undefined],
                ['future-kind', tagAt(1), UpgradeReportItemStatus.REVIEW, UpgradeReviewReason.UNSUPPORTED],
                ['excluded-entity', tagAt(2), UpgradeReportItemStatus.ERROR, undefined],
                ['no-connections', tagAt(2), UpgradeReportItemStatus.PASS, undefined],
            ])
            const envSet = report.items[1]
            expect(envSet).toMatchObject({ title: 'env-set changed', impact: BreakingChangeImpact.FLOWS_FAIL })
            expect(envSet.findings).toEqual([expect.objectContaining({ itemId: 'env-set', checkId: 'check', level: UpgradeFindingLevel.AFFECTED, detail: `${TEST_ENV} is set on the app` })])
            expect(report.items[2]).toMatchObject({ runnableFrom: tagAt(1) })
        })

        it('never drops a breaking change because of install method or edition, and passes affects through for the page to filter', async () => {
            const ctx = await createTestContext(app!)
            for (const name of ENV_MARKERS) {
                vi.stubEnv(name, undefined)
            }
            const helmOnly = { editions: [BreakingChangeEdition.CE, BreakingChangeEdition.EE], installMethods: [BreakingChangeInstallMethod.HELM] }
            const ceOnly = { editions: [BreakingChangeEdition.CE] }
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'helm-only', affects: helmOnly }), breakingChange({ id: 'every-method', affects: ceOnly }), breakingChange({ id: 'no-affects' })] })]

            const report = UpgradeReport.parse((await ctx.get('/v1/upgrades/report', { target: tagAt(1) }))?.json())

            expect(report.installMethod).toBe(UpgradeInstallMethod.OTHER)
            expect(report.items.filter((item) => ['helm-only', 'every-method', 'no-affects'].includes(item.itemId)).map((item) => [item.itemId, item.affects])).toEqual([
                ['helm-only', helmOnly],
                ['every-method', ceOnly],
                ['no-affects', undefined],
            ])
        })

        it('defaults the target to the newest release and returns the running digest, each breaking change body and every newer release', async () => {
            const ctx = await createTestContext(app!)
            const runningDigest = `sha256:${'b'.repeat(64)}`
            feed.entries = [
                { ...entry({ tag: running, breakingChanges: [] }), imageDigest: runningDigest },
                { ...entry({ tag: tagAt(1), breakingChanges: [breakingChange({ id: 'renamed-env' })] }), releaseNotes: '## Highlights' },
                entry({ tag: `${tagAt(2)}-rc.1`, kind: ReleaseKind.RC, breakingChanges: [] }),
                { ...entry({ tag: tagAt(2), breakingChanges: [] }), avoid: { reason: 'Broken migration' } },
            ]

            const report = UpgradeReport.parse((await ctx.get('/v1/upgrades/report'))?.json())

            expect(report).toMatchObject({ runningImageDigest: runningDigest, latestTag: tagAt(1), hotfixTag: null, target: tagAt(1) })
            expect(report.items.map((item) => [item.itemId, item.body])).toEqual([['renamed-env', 'What you need to do.']])
            expect(report.releases).toEqual([
                { tag: tagAt(2), releasedAt: '2026-12-01T14:00:00Z', kind: ReleaseKind.MINOR, avoid: { reason: 'Broken migration' }, breakingChanges: [] },
                { tag: `${tagAt(2)}-rc.1`, releasedAt: '2026-12-01T14:00:00Z', kind: ReleaseKind.RC, breakingChanges: [] },
                { tag: tagAt(1), releasedAt: '2026-12-01T14:00:00Z', kind: ReleaseKind.MINOR, releaseNotes: '## Highlights', breakingChanges: [{ id: 'renamed-env', title: 'renamed-env changed' }] },
            ])
        })

        it('targets the running version when the feed has nothing newer', async () => {
            const ctx = await createTestContext(app!)
            feed.entries = [entry({ tag: running, breakingChanges: [breakingChange({ id: 'already-running' })] })]

            const report = UpgradeReport.parse((await ctx.get('/v1/upgrades/report'))?.json())

            expect(report).toMatchObject({ runningTag: running, runningImageDigest: `sha256:${'a'.repeat(64)}`, latestTag: running, target: running, items: [], releases: [] })
        })

        it('evaluates at most 200 checks, counting each check inside a composite, and returns the rest as review', async () => {
            const ctx = await createTestContext(app!)
            const composite = breakingChange({ id: 'composite', check: { schemaVersion: 1, kind: 'anyOf', checks: [envPresent, envPresent, { kind: 'allOf', checks: [envPresent] }] } })
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [composite, ...Array.from({ length: 199 }, (_, index) => breakingChange({ id: `note-${index}`, check: envPresent }))] })]

            const report = UpgradeReport.parse((await ctx.get('/v1/upgrades/report', { target: tagAt(1) }))?.json())

            expect(report.items).toHaveLength(200)
            expect(report.items[0]).toMatchObject({ itemId: 'composite', status: UpgradeReportItemStatus.PASS })
            expect(report.items.filter((item) => item.status === UpgradeReportItemStatus.REVIEW).map((item) => [item.itemId, item.reviewReason])).toEqual([
                ['note-197', UpgradeReviewReason.CHECK_LIMIT],
                ['note-198', UpgradeReviewReason.CHECK_LIMIT],
            ])
        })

        it('answers only platform admins and rejects a target that is not a release tag or not in the feed', async () => {
            const ctx = await createTestContext(app!)
            expect((await ctx.get('/v1/upgrades/report', { target: 'latest' }))?.statusCode).toBe(StatusCodes.BAD_REQUEST)
            expect((await ctx.get('/v1/upgrades/report', { target: tagAt(1) }))?.statusCode).toBe(StatusCodes.CONFLICT)

            const { mockUser } = await mockBasicUser({ user: { platformId: ctx.platform.id, platformRole: PlatformRole.MEMBER } })
            const token = await generateMockToken({ type: PrincipalType.USER, id: mockUser.id, platform: { id: ctx.platform.id } })
            const member = await app!.inject({ method: 'GET', url: `/api/v1/upgrades/report?target=${tagAt(1)}`, headers: { authorization: `Bearer ${token}` } })
            expect(member.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('evaluates a full report over 20k flow versions, piece migrations included, in under 60 s', async () => {
            const ctx = await createTestContext(app!)
            await seedFlowVersions({ projectId: ctx.project.id, flows: 10_000 })
            feed.entries = [entry({ tag: tagAt(1), breakingChanges: [
                breakingChange({ id: 'slack-steps', check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '<0.10.0' } }),
                breakingChange({ id: 'fs-in-code', check: { schemaVersion: 1, kind: 'code', pattern: 'require\\(.fs.\\)' } }),
                breakingChange({ id: 'published-flows', check: { schemaVersion: 1, kind: 'rows', entity: 'flow', where: [{ op: 'notNull', column: 'publishedVersionId' }], min: 1, subject: { field: 'flowId', column: 'id' } } }),
                breakingChange({ id: 'slack-connections', check: { schemaVersion: 1, kind: 'connections', pieceName: SLACK } }),
                breakingChange({ id: 'postgres-floor', check: { schemaVersion: 1, kind: 'infra', probe: 'version', component: 'postgres', min: '12' } }),
            ], pieceMigrations: [{ piece: SLACK, from: '<0.10.0', to: '0.10.0' }] })]

            const startedAt = Date.now()
            const response = await ctx.get('/v1/upgrades/report', { target: tagAt(1) })
            const elapsedMs = Date.now() - startedAt

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const report = UpgradeReport.parse(response?.json())
            expect(report.items.map((item) => [item.itemId, item.status])).toEqual([
                ['slack-steps', UpgradeReportItemStatus.AFFECTED],
                ['fs-in-code', UpgradeReportItemStatus.AFFECTED],
                ['published-flows', UpgradeReportItemStatus.AFFECTED],
                ['slack-connections', UpgradeReportItemStatus.PASS],
                ['postgres-floor', UpgradeReportItemStatus.PASS],
                ['built-in/piece-migrations', UpgradeReportItemStatus.AFFECTED],
            ])
            expect(report.items[5].pieceMoves?.groups.map((group) => [group.from, group.to, group.stepCount, group.flowCount, group.steps.length])).toEqual([['0.9.0', '0.10.0', 10_000, 10_000, 100]])
            expect(new Set(report.items[0].findings.map((finding) => finding.subject.flowId)).size).toBe(10_000)
            expect(report.items[2].findings).toHaveLength(50)
            expect(report.items[2].findings[0].detail).toBe('10000 flow rows match this check')
            expect(elapsedMs).toBeLessThan(60_000)
        }, 300_000)
    })
})

async function evaluate({ platformId, check }: { platformId: string, check: Record<string, unknown> }): Promise<UpgradeCheckResult> {
    return upgradeCheckEngine(app!.log).evaluate({ platformId, breakingChange: { id: 'breaking-change', release: tagAt(1), check: { schemaVersion: 1, ...check } } })
}

function mcpServer({ platformId, projectId, type }: { platformId: string | null, projectId: string | null, type: McpServerType }): Record<string, unknown> {
    return { id: apId(), created: dayjs().toISOString(), updated: dayjs().toISOString(), platformId, projectId, type, token: apId(), disabledTools: [] }
}

function variable({ platformId, projectId }: { platformId: string, projectId: string }): Record<string, unknown> {
    return { id: apId(), created: dayjs().toISOString(), updated: dayjs().toISOString(), name: VARIABLE_NAME, platformId, projectId, ownerId: null, value: { iv: 'iv', data: 'data' }, metadata: null }
}

async function setupPlatform(): Promise<{ platformId: string, projectId: string, ownerId: string }> {
    const { mockPlatform, mockProject, mockOwner } = await mockAndSaveBasicSetup()
    return { platformId: mockPlatform.id, projectId: mockProject.id, ownerId: mockOwner.id }
}

async function seedFlowVersions({ projectId, flows }: { projectId: string, flows: number }): Promise<void> {
    const trigger = seededTrigger()
    for (let offset = 0; offset < flows; offset += SEED_CHUNK) {
        const chunk = Array.from({ length: Math.min(SEED_CHUNK, flows - offset) }, () => createMockFlow({ projectId, status: FlowStatus.DISABLED }))
        await databaseConnection().getRepository('flow').insert(chunk)
        await databaseConnection().getRepository('flow_version').insert(chunk.flatMap((flow) => [
            createMockFlowVersion({ flowId: flow.id, trigger, state: FlowVersionState.LOCKED, created: dayjs().subtract(1, 'hour').toISOString() }),
            createMockFlowVersion({ flowId: flow.id, trigger, state: FlowVersionState.DRAFT, created: dayjs().toISOString() }),
        ]))
    }
    await databaseConnection().query('UPDATE "flow" f SET "publishedVersionId" = v."id" FROM "flow_version" v WHERE v."flowId" = f."id" AND v."state" = $1 AND f."projectId" = $2', [FlowVersionState.LOCKED, projectId])
}

function seededTrigger(): FlowTrigger {
    return {
        type: FlowTriggerType.PIECE,
        name: 'trigger',
        displayName: 'New message',
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { pieceName: SLACK, pieceVersion: '0.9.0', triggerName: 'new_message', input: {}, propertySettings: {} },
        nextAction: {
            type: FlowActionType.CODE,
            name: 'step_1',
            displayName: 'Code',
            valid: true,
            lastUpdatedDate: dayjs().toISOString(),
            settings: { sourceCode: { code: 'const fs = require("fs")', packageJson: '{}' }, input: {}, errorHandlingOptions: {} },
        },
    }
}

function entry({ tag, kind = ReleaseKind.MINOR, breakingChanges, pieceMigrations = [] }: { tag: string, kind?: ReleaseKind, breakingChanges: BreakingChange[], pieceMigrations?: ReleaseFeedEntry['pieceMigrations'] }): ReleaseFeedEntry {
    return {
        tag,
        kind,
        line: tag.split('.').slice(0, 2).join('.'),
        releasedAt: '2026-12-01T14:00:00Z',
        imageDigest: `sha256:${'a'.repeat(64)}`,
        migrations: { blocking: 0, background: 0, breaking: [] },
        breakingChanges,
        pieceMigrations,
        supportedUntil: null,
    }
}

function breakingChange({ id, check, affects }: { id: string, check?: Record<string, unknown>, affects?: BreakingChange['affects'] }): BreakingChange {
    return { id, title: `${id} changed`, impact: BreakingChangeImpact.FLOWS_FAIL, body: 'What you need to do.', ...(check === undefined ? {} : { check }), ...(affects === undefined ? {} : { affects }) }
}

const TEST_ENV = 'AP_UPGRADE_REPORT_TEST_FLAG'
const ENV_MARKERS = ['KUBERNETES_SERVICE_HOST', 'ECS_CONTAINER_METADATA_URI', 'ECS_CONTAINER_METADATA_URI_V4', 'NOMAD_ALLOC_ID', 'AP_INSTALL_METHOD']
const SLACK = '@activepieces/piece-slack'
const GMAIL = '@activepieces/piece-gmail'
const VARIABLE_NAME = 'UPGRADE_CHECK_TOKEN'
const SEED_CHUNK = 500
const envPresent = { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'present', on: 'app' }
