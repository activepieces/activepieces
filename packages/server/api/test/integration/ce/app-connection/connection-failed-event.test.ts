import { ActivepiecesError, ErrorCode } from '@activepieces/core-utils'
import { AppConnectionStatus, AppConnectionType, ApplicationEvent, ApplicationEventName } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { appConnectionHandler } from '../../../../src/app/app-connection/app-connection-service/app-connection.handler'
import { applicationEvents } from '../../../../src/app/helper/application-events'
import { encryptUtils } from '../../../../src/app/helper/encryption'
import { db } from '../../../helpers/db'
import { createMockConnection, mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null
const workerEvents: ApplicationEvent[] = []

beforeAll(async () => {
    app = await setupTestEnvironment()
    applicationEvents(app.log).registerListeners(app.log, {
        userEvent: () => () => undefined,
        workerEvent: () => (_projectId, event) => {
            workerEvents.push(event)
        },
    })
})

afterAll(async () => {
    await teardownTestEnvironment()
})

beforeEach(() => {
    workerEvents.length = 0
})

describe('connection.failed event', () => {
    it('is sent once when revalidation moves a connection to ERROR, without the credential', async () => {
        const { platformId, projectId, connection } = await saveConnection({ status: AppConnectionStatus.ACTIVE })

        const result = await revalidateWithInvalidCredential({ platformId, projectId, connectionId: connection.id, externalId: connection.externalId })

        expect(result?.status).toBe(AppConnectionStatus.ERROR)
        const failedEvents = workerEvents.filter((event) => event.action === ApplicationEventName.CONNECTION_FAILED)
        expect(failedEvents).toHaveLength(1)
        expect(failedEvents[0]).toMatchObject({
            platformId,
            projectId,
            data: {
                connection: {
                    id: connection.id,
                    externalId: connection.externalId,
                    displayName: connection.displayName,
                    pieceName: connection.pieceName,
                    type: AppConnectionType.SECRET_TEXT,
                    status: AppConnectionStatus.ERROR,
                },
            },
        })
        expect(JSON.stringify(failedEvents[0])).not.toContain(SECRET)
    })

    it('is not sent again for a connection that is already in ERROR', async () => {
        const { platformId, projectId, connection } = await saveConnection({ status: AppConnectionStatus.ERROR })

        await revalidateWithInvalidCredential({ platformId, projectId, connectionId: connection.id, externalId: connection.externalId })

        expect(workerEvents.filter((event) => event.action === ApplicationEventName.CONNECTION_FAILED)).toHaveLength(0)
    })

    it('is not sent when revalidation keeps the connection ACTIVE', async () => {
        const { platformId, projectId, connection } = await saveConnection({ status: AppConnectionStatus.ACTIVE })

        const result = await appConnectionHandler(app!.log).revalidateConnection({
            id: connection.id,
            platformId,
            projectId,
            externalId: connection.externalId,
            validate: async () => undefined,
            log: app!.log,
        })

        expect(result?.status).toBe(AppConnectionStatus.ACTIVE)
        expect(workerEvents.filter((event) => event.action === ApplicationEventName.CONNECTION_FAILED)).toHaveLength(0)
    })
})

async function saveConnection({ status }: { status: AppConnectionStatus }): Promise<SavedConnection> {
    const { mockPlatform, mockProject, mockOwner } = await mockAndSaveBasicSetup()
    const connection = createMockConnection({ platformId: mockPlatform.id, projectIds: [mockProject.id] }, mockOwner.id)
    await db.save('app_connection', {
        ...connection,
        status,
        value: await encryptUtils.encryptObject({ type: AppConnectionType.SECRET_TEXT, secret_text: SECRET }),
    })
    return { platformId: mockPlatform.id, projectId: mockProject.id, connection }
}

async function revalidateWithInvalidCredential({ platformId, projectId, connectionId, externalId }: RevalidateParams) {
    return appConnectionHandler(app!.log).revalidateConnection({
        id: connectionId,
        platformId,
        projectId,
        externalId,
        validate: async () => {
            throw new ActivepiecesError({ code: ErrorCode.INVALID_APP_CONNECTION, params: { error: 'invalid credential' } })
        },
        log: app!.log,
    })
}

const SECRET = 'connection-failed-event-secret'

type SavedConnection = {
    platformId: string
    projectId: string
    connection: ReturnType<typeof createMockConnection>
}

type RevalidateParams = {
    platformId: string
    projectId: string
    connectionId: string
    externalId: string
}
