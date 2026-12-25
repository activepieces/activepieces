import { safeHttp } from '@activepieces/server-utils'
import { AppConnection, AppConnectionScope, AppConnectionStatus, AppConnectionType, CloudOAuth2ConnectionValue } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { appConnectionService, appConnectionsRepo } from '../../../../src/app/app-connection/app-connection-service/app-connection-service'
import { appConnectionHandler } from '../../../../src/app/app-connection/app-connection-service/app-connection.handler'
import { sharedRefreshToken } from '../../../../src/app/app-connection/app-connection-service/oauth2/shared-refresh-token'
import { encryptUtils } from '../../../../src/app/helper/encryption'
import { db } from '../../../helpers/db'
import { createMockConnection, mockAndSaveBasicSetup } from '../../../helpers/mocks'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance
const issued: string[] = []

beforeAll(async () => {
    app = await setupTestEnvironment()
    vi.spyOn(safeHttp.retryingAxios, 'post').mockImplementation(async (_url, body) => {
        const { refreshToken } = RefreshBody.parse(body)
        issued.push(refreshToken)
        const name = `${refreshToken}+${issued.length}`
        return { data: { access_token: `access:${name}`, refresh_token: name, expires_in: LIFETIME, claimed_at: dayjs().unix(), data: { team: { id: 'T1' } } } }
    })
})

afterAll(async () => {
    vi.restoreAllMocks()
    await teardownTestEnvironment()
})

beforeEach(() => {
    issued.length = 0
})

describe('connections that share a refresh token', () => {
    it('refreshes the token once and gives it to every connection, across platforms', async () => {
        const token = uniqueToken('bot')
        const first = await saveConnection({ refreshToken: token })
        const second = await saveConnection({ refreshToken: token })
        const other = await saveConnection({ refreshToken: uniqueToken('other') })
        const otherBefore = await readValue(other)

        await getConnection(first)

        const [firstValue, secondValue] = await Promise.all([readValue(first), readValue(second)])
        expect(issued).toEqual([token])
        expect(firstValue.access_token).toBe(`access:${token}+1`)
        expect(secondValue).toMatchObject({ access_token: firstValue.access_token, refresh_token: firstValue.refresh_token, claimed_at: firstValue.claimed_at })
        expect(await readValue(other)).toEqual(otherBefore)
    })

    it('refreshes the token once when both connections are used at the same time', async () => {
        const token = uniqueToken('bot')
        const connections = [await saveConnection({ refreshToken: token }), await saveConnection({ refreshToken: token })]

        const results = await Promise.all(connections.map(getConnection))

        expect(issued).toEqual([token])
        expect(results.map((result) => result?.value)).toEqual([
            expect.objectContaining({ access_token: `access:${token}+1` }),
            expect.objectContaining({ access_token: `access:${token}+1` }),
        ])
    })

    it('keeps sharing after the token was refreshed before', async () => {
        const token = uniqueToken('bot')
        const first = await saveConnection({ refreshToken: token })
        const second = await saveConnection({ refreshToken: token })
        await getConnection(first)
        await expire(second)

        await getConnection(second)

        expect(issued).toEqual([token, `${token}+1`])
        expect((await readValue(first)).access_token).toBe((await readValue(second)).access_token)
    })

    it('shares the bot token but keeps each user token, and refreshes it when it expires', async () => {
        const bot = uniqueToken('bot')
        const [firstUser, secondUser] = [uniqueToken('user'), uniqueToken('user')]
        const first = await saveConnection({ refreshToken: bot, userRefreshToken: firstUser })
        const second = await saveConnection({ refreshToken: bot, userRefreshToken: secondUser })

        await getConnection(first)
        const secondBefore = await readValue(second)
        await getConnection(second)
        const secondAfter = await readValue(second)

        expect(secondBefore.access_token).toBe((await readValue(first)).access_token)
        expect(secondBefore.data.authed_user.refresh_token).toBe(secondUser)
        expect(issued).toEqual([bot, firstUser, secondUser])
        expect(secondAfter.access_token).toBe(secondBefore.access_token)
        expect(secondAfter.data.authed_user.access_token).toBe(`access:${secondUser}+3`)
    })

    it('shares a user token that another connection holds as its main token', async () => {
        const user = uniqueToken('user')
        const withBot = await saveConnection({ refreshToken: uniqueToken('bot'), userRefreshToken: user })
        const userOnly = await saveConnection({ refreshToken: user })

        await getConnection(userOnly)

        expect((await readValue(withBot)).data.authed_user.access_token).toBe((await readValue(userOnly)).access_token)
    })

    it('never returns the token hashes', async () => {
        const connection = await saveConnection({ refreshToken: uniqueToken('bot') })

        const results = [
            await getConnection(connection),
            await appConnectionService(app.log).getOneWithoutValue({ projectId: connection.projectIds[0], platformId: connection.platformId, externalId: connection.externalId }),
        ]

        results.forEach((result) => expect(result).not.toHaveProperty('refreshTokenHashes'))
    })
})

async function saveConnection({ refreshToken, userRefreshToken }: { refreshToken: string, userRefreshToken?: string }): Promise<SavedConnection> {
    const { mockPlatform, mockProject, mockOwner } = await mockAndSaveBasicSetup()
    const value: CloudOAuth2ConnectionValue = {
        type: AppConnectionType.CLOUD_OAUTH2,
        client_id: 'client-id',
        token_type: 'bot',
        access_token: `access:${refreshToken}`,
        refresh_token: refreshToken,
        expires_in: LIFETIME,
        claimed_at: 1,
        scope: 'chat:write',
        token_url: 'https://slack.com/api/oauth.v2.access',
        data: {
            team: { id: 'T1' },
            ...(userRefreshToken ? { authed_user: { id: userRefreshToken, access_token: `access:${userRefreshToken}`, refresh_token: userRefreshToken, expires_in: LIFETIME } } : {}),
        },
    }
    const connection = {
        ...createMockConnection({ platformId: mockPlatform.id, projectIds: [mockProject.id] }, mockOwner.id),
        type: AppConnectionType.CLOUD_OAUTH2,
        scope: AppConnectionScope.PROJECT,
        status: AppConnectionStatus.ACTIVE,
    }
    await db.save('app_connection', { ...connection, value: await encryptUtils.encryptObject(value), refreshTokenHashes: await sharedRefreshToken.hashes(value) })
    return connection
}

function getConnection({ platformId, projectIds, externalId }: SavedConnection): Promise<AppConnection | null> {
    return appConnectionService(app.log).getOne({ platformId, projectId: projectIds[0], externalId })
}

async function readValue({ id }: SavedConnection): Promise<CloudOAuth2ConnectionValue> {
    const { value } = await appConnectionHandler(app.log).decryptConnection(await appConnectionsRepo().findOneByOrFail({ id }))
    if (value.type !== AppConnectionType.CLOUD_OAUTH2) {
        throw new Error('expected a CLOUD_OAUTH2 connection')
    }
    return value
}

async function expire(connection: SavedConnection): Promise<void> {
    await appConnectionsRepo().update(connection.id, { value: await encryptUtils.encryptObject({ ...await readValue(connection), claimed_at: 1 }) })
}

function uniqueToken(prefix: string): string {
    return `${prefix}-${crypto.randomUUID()}`
}

const LIFETIME = 43200

const RefreshBody = z.object({ refreshToken: z.string() })

type SavedConnection = Pick<ReturnType<typeof createMockConnection>, 'id' | 'platformId' | 'projectIds' | 'externalId'>
