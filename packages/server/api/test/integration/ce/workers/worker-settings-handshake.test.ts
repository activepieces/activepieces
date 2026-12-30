import { apId } from '@activepieces/core-utils'
import { apVersionUtil } from '@activepieces/server-utils'
import { ExecuteFlowJobData, ExecutionType, LATEST_JOB_DATA_SCHEMA_VERSION, RunEnvironment, StreamStepProgress, WebsocketServerEvent, WorkerJobType, WorkerMachineHealthcheckRequest } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { Socket } from 'socket.io'
import { accessTokenManager } from '../../../../src/app/authentication/lib/access-token-manager'
import { websocketService } from '../../../../src/app/core/websockets.service'
import { redisConnections } from '../../../../src/app/database/redis-connections'
import { jobAssignmentTracker } from '../../../../src/app/workers/job-queue/job-assignment-tracker'
import { jobBroker } from '../../../../src/app/workers/job-queue/job-broker'
import { jobQueue, JobType } from '../../../../src/app/workers/job-queue/job-queue'
import { mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
    await jobBroker(app.log).init()
})

afterEach(() => {
    vi.restoreAllMocks()
})

afterAll(async () => {
    await jobBroker(app.log).close()
    await teardownTestEnvironment()
})

describe('worker settings handshake', () => {
    it('takes one job per poll when a worker sends its settings request twice on one connection', async () => {
        await queueFlowJob()
        await queueFlowJob()
        const worker = await connectWorker()

        await worker.fetchSettings()
        await worker.fetchSettings()
        const job = await worker.rpc({ method: 'poll', payload: worker.machineInfo })

        expect(job).not.toBeNull()
        expect(jobAssignmentTracker.takeByConnection(worker.connectionId)).toHaveLength(1)
    })

    it('sends the settings when registering the worker fails', async () => {
        const redis = await redisConnections.useExisting()
        vi.spyOn(redis, 'hset').mockRejectedValueOnce(new Error('MISCONF Redis is configured to save RDB snapshots, but it is currently not able to persist on disk'))
        const worker = await connectWorker()

        const settings = await worker.fetchSettings()

        expect(settings).toMatchObject({ PUBLIC_URL: expect.any(String) })
    })

    it('sends the settings while registering the worker waits on Redis', async () => {
        const worker = await connectWorker()
        const redis = await redisConnections.useExisting()
        vi.spyOn(redis, 'hget').mockReturnValueOnce(new Promise<string | null>(() => undefined))

        const settings = await worker.fetchSettings()

        expect(settings).toMatchObject({ PUBLIC_URL: expect.any(String) })
    }, 5000)
})

async function queueFlowJob(): Promise<void> {
    const { mockPlatform, mockProject } = await mockAndSaveBasicSetup()
    const data: ExecuteFlowJobData = {
        jobType: WorkerJobType.EXECUTE_FLOW,
        schemaVersion: LATEST_JOB_DATA_SCHEMA_VERSION,
        projectId: mockProject.id,
        platformId: mockPlatform.id,
        flowId: apId(),
        flowVersionId: apId(),
        runId: apId(),
        environment: RunEnvironment.PRODUCTION,
        executionType: ExecutionType.BEGIN,
        streamStepProgress: StreamStepProgress.NONE,
        payload: { type: 'inline', value: null },
        logsFileId: apId(),
    }
    await jobQueue(app.log).add({ type: JobType.ONE_TIME, id: apId(), data })
}

async function connectWorker(): Promise<ConnectedWorker> {
    const token = await accessTokenManager(app.log).generateWorkerToken()
    const workerId = `worker-${apId()}`
    const listeners = new Map<string, SocketListener[]>()
    const middlewares: SocketMiddleware[] = []
    const fake = {
        id: apId(),
        connected: true,
        data: {},
        handshake: { auth: { token, workerId, projectWorker: false } },
        join: async (): Promise<void> => undefined,
        use: (middleware: SocketMiddleware): void => {
            middlewares.push(middleware)
        },
        on: (event: string, listener: SocketListener): void => {
            listeners.set(event, [...(listeners.get(event) ?? []), listener])
        },
        emit: (): boolean => true,
    }
    await websocketService.init(fake as unknown as Socket, app.log)
    const machineInfo: WorkerMachineHealthcheckRequest = {
        workerId,
        cpuUsagePercentage: 0,
        diskInfo: { total: 0, free: 0, used: 0, percentage: 0 },
        workerProps: { version: apVersionUtil.getCurrentRelease() },
        ramUsagePercentage: 0,
        totalAvailableRamInBytes: 0,
        totalCpuCores: 1,
        ip: '127.0.0.1',
        sandboxes: [],
    }
    return {
        connectionId: fake.id,
        machineInfo,
        fetchSettings: () => deliver({ listeners, middlewares, event: WebsocketServerEvent.FETCH_WORKER_SETTINGS, data: machineInfo }),
        rpc: (message) => deliver({ listeners, middlewares, event: 'rpc', data: message }),
    }
}

async function deliver({ listeners, middlewares, event, data }: DeliverParams): Promise<unknown> {
    await runMiddlewares({ middlewares, packet: [event, data] })
    const eventListeners = listeners.get(event) ?? []
    if (eventListeners.length === 0) {
        throw new Error(`no listener for ${event}`)
    }
    let runs: unknown[] = []
    const firstAck = await new Promise<unknown>((resolve) => {
        runs = eventListeners.map((listener) => listener(data, resolve))
    })
    await Promise.all(runs)
    return firstAck
}

function runMiddlewares({ middlewares, packet }: { middlewares: SocketMiddleware[], packet: unknown[] }): Promise<void> {
    return middlewares.reduce<Promise<void>>(
        (previous, middleware) => previous.then(() => new Promise<void>((resolve) => middleware(packet, () => resolve()))),
        Promise.resolve(),
    )
}

type SocketListener = (data: unknown, ack: (value: unknown) => void) => unknown

type SocketMiddleware = (packet: unknown[], next: () => void) => void

type DeliverParams = {
    listeners: Map<string, SocketListener[]>
    middlewares: SocketMiddleware[]
    event: string
    data: unknown
}

type ConnectedWorker = {
    connectionId: string
    machineInfo: WorkerMachineHealthcheckRequest
    fetchSettings: () => Promise<unknown>
    rpc: (message: { method: string, payload: unknown }) => Promise<unknown>
}
