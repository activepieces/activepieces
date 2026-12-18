import { FlowActionType, FlowTrigger, FlowTriggerType } from '@activepieces/core-execution'
import { FlowStatus, FlowVersionState, PlatformRole, PrincipalType, UpgradeCheckResult, UpgradeCheckStatus } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { generateMockToken } from '../../../helpers/auth'
import { createMockFlow, createMockFlowVersion, mockBasicUser } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null

beforeAll(async () => {
    app = await setupTestEnvironment()
})

afterAll(async () => {
    await teardownTestEnvironment()
})

afterEach(() => {
    vi.unstubAllEnvs()
})

describe('Trying an upgrade check on a development instance', () => {
    it('is not found outside AP_ENVIRONMENT=dev', async () => {
        const ctx = await createTestContext(app!)

        const response = await ctx.post('/v1/upgrades/checks/try', { check: TEAMS_BOT_CHECK })

        expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
    })

    it('answers only platform admins', async () => {
        vi.stubEnv('AP_ENVIRONMENT', 'dev')
        const ctx = await createTestContext(app!)
        const { mockUser } = await mockBasicUser({ user: { platformId: ctx.platform.id, platformRole: PlatformRole.MEMBER } })
        const token = await generateMockToken({ type: PrincipalType.USER, id: mockUser.id, platform: { id: ctx.platform.id } })

        const response = await app!.inject({ method: 'POST', url: '/api/v1/upgrades/checks/try', headers: { authorization: `Bearer ${token}` }, body: { check: TEAMS_BOT_CHECK } })

        expect(response.statusCode).toBe(StatusCodes.FORBIDDEN)
    })

    it('matches the Teams Bot steps that still call the removed route, and nothing on a clean platform', async () => {
        vi.stubEnv('AP_ENVIRONMENT', 'dev')
        const seeded = await createTestContext(app!)
        const clean = await createTestContext(app!)
        const affected = await saveFlow({ ctx: seeded, pieceVersion: '0.0.2' })
        await saveFlow({ ctx: seeded, pieceVersion: '0.1.0' })

        const seededResult = await tryCheck({ ctx: seeded, check: TEAMS_BOT_CHECK })
        const cleanResult = await tryCheck({ ctx: clean, check: TEAMS_BOT_CHECK })

        expect(seededResult.status).toBe(UpgradeCheckStatus.AFFECTED)
        expect(seededResult.findings.map((finding) => finding.subject.flowId)).toEqual([affected])
        expect(seededResult.findings[0].subject.stepName).toBe('step_1')
        expect(cleanResult).toEqual({ noteId: 'try', status: UpgradeCheckStatus.PASS, findings: [] })
    })

    it('matches a renamed env var only while the app still sets it', async () => {
        vi.stubEnv('AP_ENVIRONMENT', 'dev')
        const ctx = await createTestContext(app!)
        const check = { schemaVersion: 1, kind: 'env', name: 'AP_FLOW_WORKER_CONCURRENCY', op: 'present', on: 'app' }

        vi.stubEnv('AP_FLOW_WORKER_CONCURRENCY', '10')
        const set = await tryCheck({ ctx, check })
        vi.stubEnv('AP_FLOW_WORKER_CONCURRENCY', undefined)
        const unset = await tryCheck({ ctx, check })

        expect(set.status).toBe(UpgradeCheckStatus.AFFECTED)
        expect(set.findings[0].detail).toBe('AP_FLOW_WORKER_CONCURRENCY is set on the app')
        expect(unset.status).toBe(UpgradeCheckStatus.PASS)
    })

    it('reports a check this version cannot read as unsupported', async () => {
        vi.stubEnv('AP_ENVIRONMENT', 'dev')
        const ctx = await createTestContext(app!)

        const result = await tryCheck({ ctx, check: { schemaVersion: 1, kind: 'env', name: 'AP_X', op: 'present', unknownField: true } })

        expect(result.status).toBe(UpgradeCheckStatus.UNSUPPORTED)
    })
})

async function tryCheck({ ctx, check }: { ctx: TestContext, check: unknown }): Promise<UpgradeCheckResult> {
    const response = await ctx.post('/v1/upgrades/checks/try', { check })
    expect(response.statusCode).toBe(StatusCodes.OK)
    return response.json()
}

async function saveFlow({ ctx, pieceVersion }: { ctx: TestContext, pieceVersion: string }): Promise<string> {
    const flow = createMockFlow({ projectId: ctx.project.id, status: FlowStatus.DISABLED })
    await databaseConnection().getRepository('flow').save(flow)
    const version = createMockFlowVersion({ flowId: flow.id, trigger: teamsBotFlow({ pieceVersion }), state: FlowVersionState.LOCKED, created: dayjs().subtract(1, 'hour').toISOString() })
    await databaseConnection().getRepository('flow_version').save(version)
    await databaseConnection().getRepository('flow').update(flow.id, { publishedVersionId: version.id })
    return flow.id
}

function teamsBotFlow({ pieceVersion }: { pieceVersion: string }): FlowTrigger {
    return {
        type: FlowTriggerType.EMPTY,
        name: 'trigger',
        displayName: 'Select Trigger',
        valid: false,
        lastUpdatedDate: dayjs().toISOString(),
        settings: {},
        nextAction: {
            type: FlowActionType.PIECE,
            name: 'step_1',
            displayName: 'Send Channel Message as Bot',
            valid: true,
            lastUpdatedDate: dayjs().toISOString(),
            settings: { pieceName: TEAMS_BOT, pieceVersion, actionName: 'microsoft_teams_send_channel_message_as_bot', input: {}, propertySettings: {}, errorHandlingOptions: {} },
        },
    }
}

const TEAMS_BOT = '@activepieces/piece-microsoft-teams-bot'
const TEAMS_BOT_CHECK = { schemaVersion: 1, kind: 'steps', pieceName: TEAMS_BOT, versionRange: '<0.1.0' }
