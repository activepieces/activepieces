import { FlowAction, FlowActionType, FlowTrigger, FlowTriggerType } from '@activepieces/core-execution'
import { apId } from '@activepieces/core-utils'
import {
    AppConnectionType,
    BreakingChangeImpact,
    FlowOperationStatus,
    FlowStatus,
    FlowVersionState,
    MachineInformation,
    UpgradeCheckResult,
    UpgradeCheckStatus,
    UpgradeFindingLevel,
    WorkerGroupScope,
} from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { pieceUpgradeRegister } from '../../../../src/app/flows/flow-version/piece-upgrade-register'
import { upgradeCheckEngine } from '../../../../src/app/upgrades/checks/upgrade-check-engine'
import { workerMachineCache } from '../../../../src/app/workers/machine/machine-cache'
import publishedChecks from '../../../fixtures/upgrade-checks/published-checks.json'
import { createMockConnection, createMockFlow, createMockFlowVersion, createMockOAuthApp, mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(async () => {
    delete process.env.AP_UPGRADE_CHECK_TEST_FLAG
    const workers = await workerMachineCache().find()
    await workerMachineCache().delete(workers.map((worker) => worker.id))
})

describe('Upgrade check engine', () => {
    describe('env', () => {
        it('matches the app env for present, absent, sets and numeric compares', async () => {
            const { platformId } = await setupPlatform()
            process.env[TEST_ENV] = '12'

            const present = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'present', on: 'app' } })
            expect(present.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(present.findings).toEqual([{
                itemId: ITEM_ID,
                checkId: 'check',
                impact: BreakingChangeImpact.FLOWS_FAIL,
                level: UpgradeFindingLevel.AFFECTED,
                subject: { envVar: TEST_ENV },
                detail: `${TEST_ENV} is set on the app`,
            }])

            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'absent', on: 'app' } })).status).toBe(UpgradeCheckStatus.PASS)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'in', values: ['12', '13'], on: 'app' } })).status).toBe(UpgradeCheckStatus.AFFECTED)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'notIn', values: ['12'], on: 'app' } })).status).toBe(UpgradeCheckStatus.PASS)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'gt', value: 10, on: 'app' } })).status).toBe(UpgradeCheckStatus.AFFECTED)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'lte', value: 10, on: 'app' } })).status).toBe(UpgradeCheckStatus.PASS)

            delete process.env.AP_UPGRADE_CHECK_TEST_FLAG
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'absent', on: 'app' } })).status).toBe(UpgradeCheckStatus.AFFECTED)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'notIn', values: ['12'], on: 'app' } })).status).toBe(UpgradeCheckStatus.PASS)
        })

        it('reads the props each worker reports, and skips workers dedicated to another platform', async () => {
            const { platformId } = await setupPlatform()
            await workerMachineCache().upsert({ id: 'shared-low', information: machineInfo({ workerId: 'shared-low', concurrency: '2' }), type: 'SHARED' })
            await workerMachineCache().upsert({ id: 'shared-high', information: machineInfo({ workerId: 'shared-high', concurrency: '20' }), type: 'SHARED' })
            await workerMachineCache().upsert({
                id: 'other-platform',
                information: machineInfo({ workerId: 'other-platform', concurrency: '50' }),
                type: 'DEDICATED',
                workerGroupScope: WorkerGroupScope.PLATFORM,
                workerGroupId: apId(),
            })

            const result = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: 'AP_WORKER_CONCURRENCY', op: 'gte', value: 10, on: 'workers' } })

            expect(result.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(result.findings.map((finding) => finding.subject)).toEqual([{ workerId: 'shared-high', envVar: 'AP_WORKER_CONCURRENCY' }])
        })

        it('checks a renamed variable on workers by the names each worker reports, and never passes a worker that reports none', async () => {
            const { platformId } = await setupPlatform()
            await workerMachineCache().upsert({ id: 'still-old-name', information: machineInfo({ workerId: 'still-old-name', concurrency: '5', apEnvNames: ['AP_FLOW_WORKER_CONCURRENCY', 'AP_FRONTEND_URL'] }), type: 'SHARED' })
            await workerMachineCache().upsert({ id: 'renamed', information: machineInfo({ workerId: 'renamed', concurrency: '5', apEnvNames: ['AP_WORKER_CONCURRENCY'] }), type: 'SHARED' })
            const present = { schemaVersion: 1, kind: 'env', name: 'AP_FLOW_WORKER_CONCURRENCY', op: 'present', on: 'workers' }

            const result = await evaluate({ platformId, check: present })

            expect(result.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(result.findings.map((finding) => [finding.subject, finding.level])).toEqual([[{ workerId: 'still-old-name', envVar: 'AP_FLOW_WORKER_CONCURRENCY' }, UpgradeFindingLevel.AFFECTED]])

            const absent = await evaluate({ platformId, check: { ...present, name: 'AP_WORKER_CONCURRENCY', op: 'absent' } })
            expect(absent.findings.map((finding) => finding.subject)).toEqual([{ workerId: 'still-old-name', envVar: 'AP_WORKER_CONCURRENCY' }])

            await workerMachineCache().upsert({ id: 'older-worker', information: machineInfo({ workerId: 'older-worker', concurrency: '5' }), type: 'SHARED' })
            await workerMachineCache().delete(['still-old-name'])
            const withOlderWorker = await evaluate({ platformId, check: present })
            expect(withOlderWorker.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect(withOlderWorker.findings.map((finding) => [finding.subject, finding.level])).toEqual([[{ workerId: 'older-worker', envVar: 'AP_FLOW_WORKER_CONCURRENCY' }, UpgradeFindingLevel.UNSUPPORTED]])
        })

        it('compares values on workers only for the props they report, and REUSE_SANDBOX only when it is set', async () => {
            const { platformId } = await setupPlatform()
            await workerMachineCache().upsert({ id: 'reuse-default', information: machineInfo({ workerId: 'reuse-default', concurrency: '5', apEnvNames: [], reuseSandbox: 'false' }), type: 'SHARED' })
            await workerMachineCache().upsert({ id: 'reuse-set', information: machineInfo({ workerId: 'reuse-set', concurrency: '5', apEnvNames: ['AP_REUSE_SANDBOX'], reuseSandbox: 'false' }), type: 'SHARED' })

            const reuse = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: 'AP_REUSE_SANDBOX', op: 'in', values: ['false'], on: 'workers' } })
            expect(reuse.findings.map((finding) => finding.subject)).toEqual([{ workerId: 'reuse-set', envVar: 'AP_REUSE_SANDBOX' }])

            const unreported = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: 'AP_FRONTEND_URL', op: 'in', values: ['x'], on: 'workers' } })
            expect(unreported.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect(sortSubjects(unreported.findings.map((finding) => finding.subject))).toEqual([{ workerId: 'reuse-default', envVar: 'AP_FRONTEND_URL' }, { workerId: 'reuse-set', envVar: 'AP_FRONTEND_URL' }])
        })
    })

    describe('steps', () => {
        it('finds piece steps in published and draft versions by version range, never in another platform', async () => {
            const { platformId, projectId } = await setupPlatform()
            const other = await setupPlatform()
            const publishedOnly = await saveFlow({ projectId, published: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '~0.9.3' }) }) })
            const draftMovedOn = await saveFlow({
                projectId,
                published: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.0' }) }),
                draft: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.10.1' }) }),
            })
            const both = await saveFlow({
                projectId,
                published: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.1' }) }),
                draft: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.2' }) }),
            })
            await saveFlow({ projectId: other.projectId, published: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.0' }) }) })

            const result = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '<0.10.0', actions: ['send_message'] } })

            expect(result.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(sortedSubjects({ result })).toEqual(sortSubjects([
                { flowId: publishedOnly, stepName: 'step_1', pieceName: SLACK },
                { flowId: draftMovedOn, stepName: 'step_1', pieceName: SLACK },
                { flowId: both, stepName: 'step_1', pieceName: SLACK },
            ]))
            expect(result.findings.map((finding) => finding.subject.projectId)).toEqual([projectId, projectId, projectId])
            const merged = result.findings.find((finding) => finding.subject.flowId === both)
            expect(merged?.detail).toContain('published and draft version')
            const published = result.findings.find((finding) => finding.subject.flowId === draftMovedOn)
            expect(published?.detail).toContain(', published version')
        })

        it('skips flows that are being deleted', async () => {
            const { platformId, projectId } = await setupPlatform()
            const kept = await saveFlow({ projectId, published: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.0' }) }) })
            const deleting = await saveFlow({ projectId, published: pieceTrigger({ triggerName: 'new_message', version: '0.3.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.0' }) }) })
            await databaseConnection().getRepository('flow').update(deleting, { operationStatus: FlowOperationStatus.DELETING })

            const result = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '<0.10.0', actions: ['send_message'] } })

            expect(sortedSubjects({ result })).toEqual(sortSubjects([{ flowId: kept, stepName: 'step_1', pieceName: SLACK }]))
        })

        it('narrows to action or trigger names', async () => {
            const { platformId, projectId } = await setupPlatform()
            const flowId = await saveFlow({ projectId, draft: pieceTrigger({ triggerName: 'new_message', version: '0.9.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.0' }) }) })
            const range = { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '<0.10.0' }

            expect(sortedSubjects({ result: await evaluate({ platformId, check: range }) })).toEqual(sortSubjects([
                { flowId, stepName: 'trigger', pieceName: SLACK },
                { flowId, stepName: 'step_1', pieceName: SLACK },
            ]))
            expect(sortedSubjects({ result: await evaluate({ platformId, check: { ...range, triggers: ['new_message'] } }) })).toEqual([{ flowId, stepName: 'trigger', pieceName: SLACK }])
            expect((await evaluate({ platformId, check: { ...range, actions: ['delete_message'] } })).status).toBe(UpgradeCheckStatus.PASS)
            expect((await evaluate({ platformId, check: { ...range, versionRange: '>=1.0.0' } })).status).toBe(UpgradeCheckStatus.PASS)
        })

        it('walks the branches of a flow version saved before routers replaced branches', async () => {
            const { platformId, projectId } = await setupPlatform()
            const flow = createMockFlow({ projectId, status: FlowStatus.DISABLED })
            await databaseConnection().getRepository('flow').save(flow)
            const legacyBranch = {
                type: 'BRANCH',
                name: 'step_1',
                displayName: 'Branch',
                valid: true,
                settings: { conditions: [[]] },
                onSuccessAction: pieceAction({ name: 'step_2', actionName: 'send_message', version: '0.9.0' }),
                onFailureAction: null,
            }
            await databaseConnection().getRepository('flow_version').save({
                ...createMockFlowVersion({ flowId: flow.id, state: FlowVersionState.DRAFT }),
                schemaVersion: null,
                trigger: { ...emptyTrigger({ next: codeAction({ name: 'step_0', code: 'return 1' }) }), nextAction: legacyBranch },
            })

            const result = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '<0.10.0' } })

            expect(sortedSubjects({ result })).toEqual([{ flowId: flow.id, stepName: 'step_2', pieceName: SLACK }])
        })

        it('matches a step at the version the running flow migrations move it to, without saving the migrated version', async () => {
            const { platformId, projectId } = await setupPlatform()
            vi.spyOn(pieceUpgradeRegister, 'lookup').mockImplementation(async ({ pieceName, pieceVersion }) =>
                pieceName === SLACK && pieceVersion === '0.9.0' ? { target: '0.10.1' } : undefined)
            const flow = createMockFlow({ projectId, status: FlowStatus.DISABLED })
            await databaseConnection().getRepository('flow').save(flow)
            const stored = {
                ...createMockFlowVersion({ flowId: flow.id, state: FlowVersionState.DRAFT, trigger: pieceTrigger({ triggerName: 'new_message', version: '0.9.0', next: pieceAction({ name: 'step_1', actionName: 'send_message', version: '0.9.0' }) }) }),
                schemaVersion: '23',
            }
            await databaseConnection().getRepository('flow_version').save(stored)

            const before = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '<0.10.0' } })
            const after = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '0.10.1', actions: ['send_message'] } })
            vi.restoreAllMocks()

            expect(before.status).toBe(UpgradeCheckStatus.PASS)
            expect(sortedSubjects({ result: after })).toEqual([{ flowId: flow.id, stepName: 'step_1', pieceName: SLACK }])
            const saved = await databaseConnection().getRepository('flow_version').findOneByOrFail({ id: stored.id })
            expect(saved.schemaVersion).toBe('23')
            expect(saved.trigger.nextAction.settings.pieceVersion).toBe('0.9.0')
        })

        it('matches the published Teams Bot check on steps still on the version that calls the removed route, and nothing on a clean platform', async () => {
            const seeded = await setupPlatform()
            const clean = await setupPlatform()
            const affected = await saveFlow({ projectId: seeded.projectId, published: emptyTrigger({ next: teamsBotAction({ version: '0.0.2' }) }) })
            await saveFlow({ projectId: seeded.projectId, published: emptyTrigger({ next: teamsBotAction({ version: '0.1.0' }) }) })
            const check = publishedChecks.find((published) => published.id === 'example-steps-removed-route')?.check

            const seededResult = await evaluate({ platformId: seeded.platformId, check })
            const cleanResult = await evaluate({ platformId: clean.platformId, check })

            expect(seededResult.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(sortedSubjects({ result: seededResult })).toEqual([{ flowId: affected, stepName: 'step_1', pieceName: TEAMS_BOT }])
            expect(cleanResult.status).toBe(UpgradeCheckStatus.PASS)
            expect(cleanResult.findings).toEqual([])
        })

        it('pages through more flows than one batch', async () => {
            const { platformId, projectId } = await setupPlatform()
            const flowIds = await saveFlows({ projectId, count: 130, trigger: pieceTrigger({ triggerName: 'new_message', version: '0.9.0' }) })

            const result = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'steps', pieceName: SLACK, versionRange: '^0.9.0' } })

            expect(result.findings.map((finding) => finding.subject.flowId).sort()).toEqual([...flowIds].sort())
        })
    })

    describe('code', () => {
        it('matches code step source with a runtime filter, never in another platform', async () => {
            const { platformId, projectId } = await setupPlatform()
            const other = await setupPlatform()
            const nodeFlow = await saveFlow({ projectId, published: emptyTrigger({ next: codeAction({ name: 'step_1', code: 'const fs = require("fs")', useDeno: false }) }) })
            const denoFlow = await saveFlow({ projectId, draft: emptyTrigger({ next: codeAction({ name: 'step_1', code: 'const fs = REQUIRE("fs")', useDeno: true }) }) })
            const defaultDenoFlow = await saveFlow({ projectId, draft: emptyTrigger({ next: codeAction({ name: 'step_1', code: 'const fs = require("fs")' }) }) })
            await saveFlow({ projectId, draft: emptyTrigger({ next: codeAction({ name: 'step_1', code: 'return 1', useDeno: false }) }) })
            await saveFlow({ projectId: other.projectId, published: emptyTrigger({ next: codeAction({ name: 'step_1', code: 'require("fs")', useDeno: false }) }) })

            const nodeOnly = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'code', pattern: 'require\\(.fs.\\)', runtime: 'node' } })
            expect(sortedSubjects({ result: nodeOnly })).toEqual([{ flowId: nodeFlow, stepName: 'step_1' }])

            const anyCase = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'code', pattern: 'require\\(.fs.\\)', ignoreCase: true } })
            expect(sortedSubjects({ result: anyCase })).toEqual(sortSubjects([{ flowId: nodeFlow, stepName: 'step_1' }, { flowId: denoFlow, stepName: 'step_1' }, { flowId: defaultDenoFlow, stepName: 'step_1' }]))

            const denoOnly = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'code', pattern: 'require\\(.fs.\\)', runtime: 'deno' } })
            expect(sortedSubjects({ result: denoOnly })).toEqual([{ flowId: defaultDenoFlow, stepName: 'step_1' }])
        })
    })

    describe('connections', () => {
        it('finds connections and the platform OAuth app for a piece, never in another platform', async () => {
            const { platformId, ownerId } = await setupPlatform()
            const other = await setupPlatform()
            const oauth2 = { ...createMockConnection({ platformId, pieceName: SLACK }, ownerId), type: AppConnectionType.OAUTH2 }
            const secret = createMockConnection({ platformId, pieceName: SLACK }, ownerId)
            const gmail = createMockConnection({ platformId, pieceName: '@activepieces/piece-gmail' }, ownerId)
            const otherSlack = createMockConnection({ platformId: other.platformId, pieceName: SLACK }, other.ownerId)
            await databaseConnection().getRepository('app_connection').save([oauth2, secret, gmail, otherSlack])
            await databaseConnection().getRepository('oauth_app').save([
                await createMockOAuthApp({ platformId, pieceName: SLACK }),
                await createMockOAuthApp({ platformId: other.platformId, pieceName: SLACK }),
            ])

            const all = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'connections', pieceName: SLACK } })
            expect(sortedSubjects({ result: all })).toEqual(sortSubjects([
                { connectionId: oauth2.id, pieceName: SLACK },
                { connectionId: secret.id, pieceName: SLACK },
                { pieceName: SLACK },
            ]))
            expect(all.findings.every((finding) => !finding.detail.includes('secret_text'))).toBe(true)

            const byType = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'connections', pieceName: SLACK, authType: 'OAUTH2' } })
            expect(sortedSubjects({ result: byType })).toEqual([{ connectionId: oauth2.id, pieceName: SLACK }])

            const platformOAuth = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'connections', pieceName: SLACK, authType: 'PLATFORM_OAUTH2' } })
            expect(sortedSubjects({ result: platformOAuth })).toEqual([{ pieceName: SLACK }])
        })
    })

    describe('composition', () => {
        it('allOf matches only when every check matches, and anyOf when one does', async () => {
            const { platformId, ownerId } = await setupPlatform()
            process.env[TEST_ENV] = 'on'
            const connection = createMockConnection({ platformId, pieceName: SLACK }, ownerId)
            await databaseConnection().getRepository('app_connection').save(connection)
            const envSet = { kind: 'env', name: TEST_ENV, op: 'present', on: 'app' }
            const connections = { kind: 'connections', pieceName: SLACK, authType: 'SECRET_TEXT' }
            const noSteps = { kind: 'steps', pieceName: SLACK, versionRange: '*' }

            const both = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'allOf', checks: [envSet, connections] } })
            expect(both.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(both.findings.map((finding) => finding.checkId)).toEqual(['check.checks.0', 'check.checks.1'])

            expect(await evaluate({ platformId, check: { schemaVersion: 1, kind: 'allOf', checks: [envSet, noSteps] } })).toEqual({ itemId: ITEM_ID, status: UpgradeCheckStatus.PASS, findings: [] })

            const either = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'anyOf', checks: [noSteps, { kind: 'anyOf', checks: [connections] }] } })
            expect(either.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(either.findings.map((finding) => finding.checkId)).toEqual(['check.checks.1.checks.0'])

            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'anyOf', checks: [noSteps, noSteps] } })).status).toBe(UpgradeCheckStatus.PASS)
        })
    })

    describe('unsupported', () => {
        it('reports a kind or schemaVersion this image does not know as unsupported with the release that runs it, never pass', async () => {
            const { platformId } = await setupPlatform()
            const futureKind = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'egress', host: 'example.com' } })
            expect(futureKind).toEqual({
                itemId: ITEM_ID,
                status: UpgradeCheckStatus.UNSUPPORTED,
                runnableFrom: RELEASE,
                findings: [{ itemId: ITEM_ID, checkId: 'check', impact: BreakingChangeImpact.FLOWS_FAIL, level: UpgradeFindingLevel.UNSUPPORTED, subject: {}, detail: `This version cannot run this check. Activepieces ${RELEASE} or later can.` }],
            })

            expect((await evaluate({ platformId, check: { schemaVersion: 2, kind: 'env', name: TEST_ENV, op: 'absent' } })).status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect((await evaluate({ platformId, check: { kind: 'env', name: TEST_ENV, op: 'absent' } })).status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'env', name: TEST_ENV, op: 'matches', pattern: 'x' } })).status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect((await evaluate({ platformId, check: { schemaVersion: 1, kind: 'rows', entity: 'added_in_a_future_release', where: [], min: 1, subject: { field: 'flowId', column: 'id' } } })).status).toBe(UpgradeCheckStatus.UNSUPPORTED)

            const nested = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'anyOf', checks: [{ kind: 'steps', pieceName: SLACK, versionRange: '*' }, { kind: 'egress', host: 'example.com' }] } })
            expect(nested.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect(nested.runnableFrom).toBe(RELEASE)
            expect(nested.findings.map((finding) => finding.checkId)).toEqual(['check.checks.1'])
        })

        it('reports a composite with fields or a schemaVersion this image does not know as unsupported, and still runs its known siblings', async () => {
            const { platformId, ownerId } = await setupPlatform()
            await databaseConnection().getRepository('app_connection').save(createMockConnection({ platformId, pieceName: SLACK }, ownerId))
            const noSteps = { kind: 'steps', pieceName: SLACK, versionRange: '*' }
            const matching = { kind: 'connections', pieceName: SLACK }

            const extraField = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'allOf', checks: [noSteps], atLeast: 2 } })
            expect(extraField.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect(extraField.runnableFrom).toBe(RELEASE)

            const nestedVersion = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'anyOf', checks: [noSteps, { kind: 'allOf', schemaVersion: 2, checks: [noSteps] }] } })
            expect(nestedVersion.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
            expect(nestedVersion.findings.map((finding) => finding.checkId)).toEqual(['check.checks.1'])

            const knownSibling = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'anyOf', checks: [matching, { kind: 'anyOf', checks: [noSteps], atLeast: 2 }] } })
            expect(knownSibling.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(knownSibling.findings.map((finding) => finding.level)).toEqual([UpgradeFindingLevel.AFFECTED, UpgradeFindingLevel.UNSUPPORTED])
        })

        it('lets a known check that does not match settle allOf even when a sibling is unsupported', async () => {
            const { platformId } = await setupPlatform()
            const result = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'allOf', checks: [{ kind: 'steps', pieceName: SLACK, versionRange: '*' }, { kind: 'egress', host: 'example.com' }] } })
            expect(result.status).toBe(UpgradeCheckStatus.PASS)
        })
    })

    describe('error', () => {
        it('reports an evaluator that throws as error for that check without stopping its siblings', async () => {
            const { platformId, ownerId } = await setupPlatform()
            await databaseConnection().getRepository('app_connection').save(createMockConnection({ platformId, pieceName: SLACK }, ownerId))
            const broken = { kind: 'steps', pieceName: SLACK, versionRange: 'not a range' }
            const matching = { kind: 'connections', pieceName: SLACK }

            const alone = await evaluate({ platformId, check: { schemaVersion: 1, ...broken } })
            expect(alone.status).toBe(UpgradeCheckStatus.ERROR)
            expect(alone.findings).toEqual([expect.objectContaining({ level: UpgradeFindingLevel.ERROR, checkId: 'check', detail: expect.stringContaining('not a semver range') })])

            const anyOf = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'anyOf', checks: [broken, matching] } })
            expect(anyOf.status).toBe(UpgradeCheckStatus.AFFECTED)
            expect(anyOf.findings.map((finding) => finding.level)).toEqual([UpgradeFindingLevel.ERROR, UpgradeFindingLevel.AFFECTED])

            const allOf = await evaluate({ platformId, check: { schemaVersion: 1, kind: 'allOf', checks: [broken, matching] } })
            expect(allOf.status).toBe(UpgradeCheckStatus.ERROR)
            expect(UpgradeCheckResult.parse(allOf)).toEqual(allOf)
        })
    })
})

async function evaluate({ platformId, check }: { platformId: string, check: unknown }): Promise<UpgradeCheckResult> {
    return upgradeCheckEngine(app!.log).evaluate({ platformId, breakingChange: { id: ITEM_ID, release: RELEASE, impact: BreakingChangeImpact.FLOWS_FAIL, check } })
}

async function setupPlatform(): Promise<{ platformId: string, projectId: string, ownerId: string }> {
    const { mockPlatform, mockProject, mockOwner } = await mockAndSaveBasicSetup()
    return { platformId: mockPlatform.id, projectId: mockProject.id, ownerId: mockOwner.id }
}

async function saveFlow({ projectId, published, draft }: { projectId: string, published?: FlowTrigger, draft?: FlowTrigger }): Promise<string> {
    const flow = createMockFlow({ projectId, status: FlowStatus.DISABLED })
    await databaseConnection().getRepository('flow').save(flow)
    if (published !== undefined) {
        const version = createMockFlowVersion({ flowId: flow.id, trigger: published, state: FlowVersionState.LOCKED, created: dayjs().subtract(1, 'hour').toISOString() })
        await databaseConnection().getRepository('flow_version').save(version)
        await databaseConnection().getRepository('flow').update(flow.id, { publishedVersionId: version.id })
    }
    if (draft !== undefined) {
        await databaseConnection().getRepository('flow_version').save(createMockFlowVersion({ flowId: flow.id, trigger: draft, state: FlowVersionState.DRAFT, created: dayjs().toISOString() }))
    }
    return flow.id
}

async function saveFlows({ projectId, count, trigger }: { projectId: string, count: number, trigger: FlowTrigger }): Promise<string[]> {
    const flows = Array.from({ length: count }, () => createMockFlow({ projectId, status: FlowStatus.DISABLED }))
    await databaseConnection().getRepository('flow').save(flows)
    await databaseConnection().getRepository('flow_version').save(flows.map((flow) => createMockFlowVersion({ flowId: flow.id, trigger, state: FlowVersionState.DRAFT })))
    return flows.map((flow) => flow.id)
}

function pieceTrigger({ triggerName, version, next }: { triggerName: string, version: string, next?: FlowAction }): FlowTrigger {
    return {
        type: FlowTriggerType.PIECE,
        name: 'trigger',
        displayName: 'New message',
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { pieceName: SLACK, pieceVersion: version, triggerName, input: {}, propertySettings: {} },
        nextAction: next,
    }
}

function emptyTrigger({ next }: { next: FlowAction }): FlowTrigger {
    return {
        type: FlowTriggerType.EMPTY,
        name: 'trigger',
        displayName: 'Select Trigger',
        valid: false,
        lastUpdatedDate: dayjs().toISOString(),
        settings: {},
        nextAction: next,
    }
}

function pieceAction({ name, actionName, version }: { name: string, actionName: string, version: string }): FlowAction {
    return {
        type: FlowActionType.PIECE,
        name,
        displayName: 'Send message',
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { pieceName: SLACK, pieceVersion: version, actionName, input: {}, propertySettings: {}, errorHandlingOptions: {} },
    }
}

function teamsBotAction({ version }: { version: string }): FlowAction {
    return {
        type: FlowActionType.PIECE,
        name: 'step_1',
        displayName: 'Send Channel Message as Bot',
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { pieceName: TEAMS_BOT, pieceVersion: version, actionName: 'microsoft_teams_send_channel_message_as_bot', input: {}, propertySettings: {}, errorHandlingOptions: {} },
    }
}

function codeAction({ name, code, useDeno }: { name: string, code: string, useDeno?: boolean }): FlowAction {
    return {
        type: FlowActionType.CODE,
        name,
        displayName: 'Code',
        valid: true,
        lastUpdatedDate: dayjs().toISOString(),
        settings: { sourceCode: { code, packageJson: '{}' }, input: {}, errorHandlingOptions: {}, ...(useDeno === undefined ? {} : { useDeno }) },
    }
}

function machineInfo({ workerId, concurrency, apEnvNames, reuseSandbox }: { workerId: string, concurrency: string, apEnvNames?: string[], reuseSandbox?: string }): MachineInformation {
    return {
        ...(apEnvNames === undefined ? {} : { apEnvNames }),
        workerId,
        cpuUsagePercentage: 0,
        ramUsagePercentage: 0,
        totalAvailableRamInBytes: 0,
        totalCpuCores: 1,
        ip: '127.0.0.1',
        diskInfo: { total: 100, free: 50, used: 50, percentage: 50 },
        workerProps: { WORKER_CONCURRENCY: concurrency, ...(reuseSandbox === undefined ? {} : { REUSE_SANDBOX: reuseSandbox }) },
        sandboxes: [],
    }
}

function sortedSubjects({ result }: { result: UpgradeCheckResult }): UpgradeCheckResult['findings'][number]['subject'][] {
    return sortSubjects(result.findings.map(({ subject: { projectId: _projectId, ...subject } }) => subject))
}

function sortSubjects<T>(subjects: T[]): T[] {
    return [...subjects].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
}

const TEST_ENV = 'AP_UPGRADE_CHECK_TEST_FLAG'
const ITEM_ID = 'rename-flow-worker-concurrency'
const RELEASE = '0.95.0'
const SLACK = '@activepieces/piece-slack'
const TEAMS_BOT = '@activepieces/piece-microsoft-teams-bot'
