import { ErrorCode } from '@activepieces/core-utils'
import { AppConnectionType, CloudOAuth2ConnectionValue } from '@activepieces/shared'
import axios, { AxiosError, AxiosHeaders, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { FastifyBaseLogger } from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { oauth2Util } from '../../../../src/app/app-connection/app-connection-service/oauth2/oauth2-util'
import { cloudOAuth2Service } from '../../../../src/app/app-connection/app-connection-service/oauth2/services/cloud-oauth2-service'

const PIECE_NAME = '@activepieces/piece-gitlab'

const secretsService = vi.fn<(config: InternalAxiosRequestConfig) => Promise<AxiosResponse>>()
axios.defaults.adapter = (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => secretsService(config)

const log = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() } as unknown as FastifyBaseLogger

function claimGitlabCode(): Promise<unknown> {
    return cloudOAuth2Service(log).claim({
        projectId: 'project-id',
        platformId: 'platform-id',
        pieceName: PIECE_NAME,
        request: {
            code: 'single-use-code',
            clientId: 'gitlab-client-id',
            tokenUrl: 'https://gitlab.com/oauth/token',
            props: {},
        },
    })
}

function secretsServiceReplies(status: number, data: unknown): (config: InternalAxiosRequestConfig) => Promise<AxiosResponse> {
    return async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
        const response = { status, statusText: String(status), data, headers: new AxiosHeaders(), config }
        if (status >= 400) {
            throw new AxiosError(`Request failed with status code ${status}`, AxiosError.ERR_BAD_RESPONSE, config, undefined, response)
        }
        return response
    }
}

describe('cloudOAuth2Service.claim', () => {
    beforeEach(() => {
        secretsService.mockReset()
        vi.mocked(log.error).mockReset()
        vi.useFakeTimers()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it.each([500, 502, 503, 504, 520, 522, 524])('sends the single-use code once when the answer is %i, which can come after the code was used', async (status) => {
        secretsService.mockImplementation(secretsServiceReplies(status, ''))

        const claimFails = expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM, params: { pieceName: PIECE_NAME } },
        })
        await vi.runAllTimersAsync()
        await claimFails
        expect(secretsService).toHaveBeenCalledTimes(1)
    })

    it('sends the single-use code once when the secrets service does not answer in time', async () => {
        secretsService.mockRejectedValue(new AxiosError('timeout of 10000ms exceeded', AxiosError.ECONNABORTED))

        const claimFails = expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM },
        })
        await vi.runAllTimersAsync()
        await claimFails
        expect(secretsService).toHaveBeenCalledTimes(1)
    })

    it.each([521, 523, 525, 526])('retries when Cloudflare answers %i, which means the secrets service never got the code', async (status) => {
        secretsService
            .mockImplementationOnce(secretsServiceReplies(status, ''))
            .mockImplementationOnce(secretsServiceReplies(201, { access_token: 'access', refresh_token: 'refresh' }))

        const claim = claimGitlabCode()
        await vi.runAllTimersAsync()

        await expect(claim).resolves.toMatchObject({ access_token: 'access', refresh_token: 'refresh' })
        expect(secretsService).toHaveBeenCalledTimes(2)
        expect(secretsService.mock.calls[1][0].data).toBe(secretsService.mock.calls[0][0].data)
    })

    it('gives up after 3 attempts when Cloudflare keeps failing to reach the secrets service', async () => {
        secretsService.mockImplementation(secretsServiceReplies(521, ''))

        const claimFails = expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM },
        })
        await vi.runAllTimersAsync()
        await claimFails
        expect(secretsService).toHaveBeenCalledTimes(3)
        expect(log.error).toHaveBeenCalledWith(
            expect.objectContaining({ secretsService: { responseStatus: 521 } }),
            expect.any(String),
        )
    })

    it('stops retrying once the answer could come from the secrets service itself', async () => {
        secretsService
            .mockImplementationOnce(secretsServiceReplies(523, ''))
            .mockImplementationOnce(secretsServiceReplies(500, ''))

        const claimFails = expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM },
        })
        await vi.runAllTimersAsync()
        await claimFails
        expect(secretsService).toHaveBeenCalledTimes(2)
    })

    it('logs the status and the OAuth2 error the secrets service answered with', async () => {
        secretsService.mockImplementation(secretsServiceReplies(400, {
            error: 'invalid_grant',
            error_description: 'The provided authorization grant is invalid',
        }))

        await expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM },
        })
        expect(log.error).toHaveBeenCalledWith(
            expect.objectContaining({
                piece: { name: PIECE_NAME },
                secretsService: {
                    responseStatus: 400,
                    oauthError: 'invalid_grant',
                    oauthErrorDescription: 'The provided authorization grant is invalid',
                },
            }),
            expect.any(String),
        )
    })

    it('never logs the rest of the reply and caps the OAuth2 error fields', async () => {
        secretsService.mockImplementation(secretsServiceReplies(502, {
            error: 'server_error',
            error_description: 'x'.repeat(5000),
            access_token: 'leaked-access-token',
            code: 'leaked-code',
        }))

        await expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM },
        })
        const [fields] = vi.mocked(log.error).mock.calls[0]
        expect(fields).toMatchObject({
            secretsService: { responseStatus: 502, oauthError: 'server_error', oauthErrorDescription: 'x'.repeat(300) },
        })
        expect(JSON.stringify(fields)).not.toContain('leaked')
    })

    it('logs no reply fields when the secrets service does not answer', async () => {
        secretsService.mockRejectedValue(new AxiosError('timeout of 10000ms exceeded', AxiosError.ECONNABORTED))

        await expect(claimGitlabCode()).rejects.toMatchObject({
            error: { code: ErrorCode.INVALID_CLOUD_CLAIM },
        })
        expect(log.error).toHaveBeenCalledWith(
            expect.objectContaining({ secretsService: {} }),
            expect.any(String),
        )
    })

    it('returns the claimed tokens with the token url and props', async () => {
        secretsService.mockImplementation(secretsServiceReplies(201, { access_token: 'access', refresh_token: 'refresh' }))

        await expect(claimGitlabCode()).resolves.toMatchObject({
            access_token: 'access',
            refresh_token: 'refresh',
            token_url: 'https://gitlab.com/oauth/token',
            props: {},
        })
        expect(secretsService).toHaveBeenCalledTimes(1)
        expect(secretsService.mock.calls[0][0].url).toBe('https://secrets.activepieces.com/claim')
    })
})

describe('cloudOAuth2Service.refresh with a Slack user token', () => {
    const slackConnection: CloudOAuth2ConnectionValue = {
        type: AppConnectionType.CLOUD_OAUTH2,
        client_id: 'slack-client-id',
        token_type: 'bot',
        access_token: 'old-bot',
        refresh_token: 'old-bot-refresh',
        expires_in: 43200,
        claimed_at: 1,
        scope: 'chat:write',
        token_url: 'https://slack.com/api/oauth.v2.access',
        data: { team: { id: 'T1' }, authed_user: { id: 'U1', access_token: 'old-user', refresh_token: 'old-user-refresh' } },
    }
    const botReply = { access_token: 'new-bot', refresh_token: 'new-bot-refresh', expires_in: 43200, claimed_at: 2, data: { team: { id: 'T1' } } }
    const newUser = { access_token: 'new-user', refresh_token: 'new-user-refresh' }

    function refresh(connectionValue: CloudOAuth2ConnectionValue): Promise<CloudOAuth2ConnectionValue> {
        return cloudOAuth2Service(log).refresh({ pieceName: '@activepieces/piece-slack', platformId: 'platform-id', projectId: 'project-id', connectionValue })
    }

    beforeEach(() => {
        secretsService.mockReset()
        vi.mocked(log.error).mockReset()
    })

    it.each([
        ['top level', newUser],
        ['under data.authed_user', { data: { authed_user: newUser } }],
    ])('refreshes the bot and the user token when the user token comes back %s', async (_layout, userReply) => {
        secretsService
            .mockImplementationOnce(secretsServiceReplies(200, botReply))
            .mockImplementationOnce(secretsServiceReplies(200, userReply))

        await expect(refresh(slackConnection)).resolves.toMatchObject({
            access_token: 'new-bot',
            refresh_token: 'new-bot-refresh',
            data: { team: { id: 'T1' }, authed_user: { id: 'U1', ...newUser } },
        })
        expect(secretsService.mock.calls.map(([config]) => JSON.parse(config.data).refreshToken)).toEqual(['old-bot-refresh', 'old-user-refresh'])
    })

    it.each([
        ['is rejected', 400, { error: 'invalid_refresh_token' }],
        ['comes back as ok false', 200, { ok: false, error: 'invalid_refresh_token' }],
    ])('keeps the new bot tokens when the user refresh %s', async (_case, status, userReply) => {
        secretsService
            .mockImplementationOnce(secretsServiceReplies(200, botReply))
            .mockImplementationOnce(secretsServiceReplies(status, userReply))

        const refreshed = await refresh(slackConnection)

        expect(refreshed).toMatchObject({
            access_token: 'new-bot',
            refresh_token: 'new-bot-refresh',
            data: { authed_user: { access_token: 'old-user', refresh_token: 'old-user-refresh' } },
        })
        const userToken = refreshed.data.authed_user
        expect(oauth2Util(log).isExpired(userToken)).toBe(false)
        expect(oauth2Util(log).isExpired({ ...userToken, claimed_at: userToken.claimed_at - 301 })).toBe(true)
        expect(userToken.expires_in).toBe(slackConnection.data.authed_user.expires_in)
        expect(log.error).toHaveBeenCalledTimes(1)
        const logged = JSON.stringify(vi.mocked(log.error).mock.calls)
        expect(logged).toContain('invalid_refresh_token')
        expect(logged).not.toContain('old-user')
    })

    it('keeps the connection and retries soon when the main refresh comes back as ok false', async () => {
        secretsService.mockImplementation(secretsServiceReplies(200, { claimed_at: 2, data: { ok: false, error: 'invalid_code' } }))
        const connection = { ...slackConnection, data: { team: { id: 'T1' } } }

        const refreshed = await refresh(connection)

        expect(refreshed).toEqual({ ...connection, claimed_at: expect.any(Number) })
        expect(oauth2Util(log).isExpired(refreshed)).toBe(false)
        expect(oauth2Util(log).isExpired({ ...refreshed, claimed_at: refreshed.claimed_at - 301 })).toBe(true)
        expect(JSON.stringify(vi.mocked(log.error).mock.calls)).toContain('invalid_code')
    })

    it('makes one call and leaves data alone for connections without a user token', async () => {
        secretsService.mockImplementation(secretsServiceReplies(200, botReply))

        const refreshed = await refresh({ ...slackConnection, data: { old: true } })
        expect(refreshed.data).toEqual(botReply.data)
        expect(secretsService).toHaveBeenCalledTimes(1)
    })
})
