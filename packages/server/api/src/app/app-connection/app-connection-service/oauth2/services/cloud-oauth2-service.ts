
import { ActivepiecesError, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { OAuth2AuthorizationMethod } from '@activepieces/pieces-framework'
import { safeHttp } from '@activepieces/server-utils'
import { AppConnectionType, CloudOAuth2ConnectionValue } from '@activepieces/shared'
import { AxiosError } from 'axios'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { sleep } from '../../../../helper/sleep'
import { system } from '../../../../helper/system/system'
import {
    ClaimOAuth2Request,
    OAuth2Service,
    RefreshOAuth2Request,
} from '../oauth2-service'
import { DEFAULT_LIFETIME_SECONDS, oauth2Util, REFRESH_BUFFER_SECONDS } from '../oauth2-util'
import { sharedRefreshToken } from '../shared-refresh-token'

export const cloudOAuth2Service = (log: FastifyBaseLogger): OAuth2Service<CloudOAuth2ConnectionValue> => ({
    refresh: async ({
        pieceName,
        connectionValue,
    }: RefreshOAuth2Request<CloudOAuth2ConnectionValue>): Promise<CloudOAuth2ConnectionValue> => {
        const userToken = sharedRefreshToken.userTokenOf(connectionValue)
        const mainExpired = oauth2Util(log).isExpired(connectionValue)
        const userExpired = !isNil(userToken) && oauth2Util(log).isExpired(userToken)
        const response = mainExpired || !userExpired ? await refreshMain({ pieceName, connectionValue, log }) : {}
        const authedUser = userExpired || !mainExpired ? await refreshAuthedUser({ pieceName, connectionValue, log }) : userToken
        return {
            ...connectionValue,
            ...response,
            ...(isNil(authedUser) ? {} : { data: { ...connectionValue.data, ...response.data, authed_user: authedUser } }),
            props: connectionValue.props,
            type: AppConnectionType.CLOUD_OAUTH2,
        }
    },
    claim: async ({
        request,
        pieceName,
    }: ClaimOAuth2Request): Promise<CloudOAuth2ConnectionValue> => {
        try {
            const cloudRequest: ClaimWithCloudRequest = {
                code: request.code,
                codeVerifier: request.codeVerifier,
                authorizationMethod: request.authorizationMethod,
                clientId: request.clientId,
                tokenUrl: request.tokenUrl,
                pieceName,
                edition: system.getEdition(),
            }
            const value = await postClaim(cloudRequest)
            return {
                ...value,
                token_url: request.tokenUrl,
                props: request.props,
                type: AppConnectionType.CLOUD_OAUTH2,
            }
        }
        catch (e: unknown) {
            log.error({
                error: e,
                piece: { name: pieceName },
                secretsService: describeSecretsServiceReply(e),
            }, '[cloudOAuth2Service#claim] Secrets service could not claim the authorization code')
            throw new ActivepiecesError({
                code: ErrorCode.INVALID_CLOUD_CLAIM,
                params: {
                    pieceName,
                },
            })
        }
    },
})

async function postRefresh({ pieceName, connectionValue, refreshToken }: RefreshRequest & { refreshToken: string }): Promise<Partial<CloudOAuth2ConnectionValue>> {
    const response = await safeHttp.retryingAxios.post<Partial<CloudOAuth2ConnectionValue>>('https://secrets.activepieces.com/refresh', {
        refreshToken,
        pieceName,
        clientId: connectionValue.client_id,
        edition: system.getEdition(),
        authorizationMethod: connectionValue.authorization_method,
        tokenUrl: connectionValue.token_url,
    }, {
        timeout: 20000,
    })
    return response.data
}

async function refreshMain({ log, ...request }: RefreshRequest & { log: FastifyBaseLogger }): Promise<Partial<CloudOAuth2ConnectionValue>> {
    const { refresh_token: refreshToken, expires_in: lifetime } = request.connectionValue
    const reply = await postRefresh({ ...request, refreshToken })
    if (!isNil(reply.access_token)) {
        return reply
    }
    log.error({
        piece: { name: request.pieceName },
        secretsService: describeRefusedRefresh(reply),
    }, '[cloudOAuth2Service#refresh] The refresh returned no token, keeping the previous one')
    return { claimed_at: claimedAtForRetry(lifetime) }
}

async function refreshAuthedUser({ log, ...request }: RefreshRequest & { log: FastifyBaseLogger }): Promise<Record<string, unknown> | undefined> {
    const authedUser = sharedRefreshToken.userTokenOf(request.connectionValue)
    const { refresh_token: refreshToken, expires_in: lifetime } = authedUser ?? {}
    if (isNil(refreshToken)) {
        return authedUser
    }
    const { data: reply, error } = await tryCatch(() => postRefresh({ ...request, refreshToken }))
    const refreshed = RefreshedUserToken.safeParse(reply?.data?.authed_user ?? reply)
    if (refreshed.success) {
        return { ...authedUser, ...refreshed.data, claimed_at: dayjs().unix() }
    }
    log.error({
        piece: { name: request.pieceName },
        secretsService: isNil(error) ? describeRefusedRefresh(reply) : describeSecretsServiceReply(error),
    }, '[cloudOAuth2Service#refresh] Could not refresh the user token, keeping the previous one')
    return { ...authedUser, claimed_at: claimedAtForRetry(lifetime) }
}

function claimedAtForRetry(lifetime = DEFAULT_LIFETIME_SECONDS): number {
    return dayjs().unix() + REFRESH_RETRY_SECONDS + REFRESH_BUFFER_SECONDS - lifetime
}

function describeRefusedRefresh(reply: Partial<CloudOAuth2ConnectionValue> | null): SecretsServiceReply {
    return { oauthError: OAuth2ErrorReply.safeParse(reply?.data ?? reply).data?.error?.slice(0, MAX_OAUTH2_ERROR_LENGTH) }
}

async function postClaim(cloudRequest: ClaimWithCloudRequest, attempt = 1): Promise<CloudOAuth2ConnectionValue> {
    try {
        const response = await safeHttp.axios.post<CloudOAuth2ConnectionValue>(
            'https://secrets.activepieces.com/claim',
            cloudRequest,
            {
                timeout: 10000,
            },
        )
        return response.data
    }
    catch (e: unknown) {
        if (attempt < MAX_CLAIM_ATTEMPTS && cloudflareNeverReachedSecretsService(e)) {
            await sleep(CLAIM_RETRY_DELAY_MS)
            return postClaim(cloudRequest, attempt + 1)
        }
        throw e
    }
}

function cloudflareNeverReachedSecretsService(e: unknown): boolean {
    return e instanceof AxiosError
        && !isNil(e.response)
        && CLOUDFLARE_ORIGIN_NOT_REACHED_STATUSES.includes(e.response.status)
}

function describeSecretsServiceReply(e: unknown): SecretsServiceReply {
    if (!(e instanceof AxiosError) || isNil(e.response)) {
        return {}
    }
    const oauth2Error = OAuth2ErrorReply.safeParse(e.response.data)
    return {
        responseStatus: e.response.status,
        oauthError: oauth2Error.data?.error?.slice(0, MAX_OAUTH2_ERROR_LENGTH),
        oauthErrorDescription: oauth2Error.data?.error_description?.slice(0, MAX_OAUTH2_ERROR_LENGTH),
    }
}

const MAX_OAUTH2_ERROR_LENGTH = 300

const REFRESH_RETRY_SECONDS = 5 * 60

const MAX_CLAIM_ATTEMPTS = 3

const CLAIM_RETRY_DELAY_MS = 2000

const CLOUDFLARE_ORIGIN_NOT_REACHED_STATUSES = [521, 523, 525, 526]

const OAuth2ErrorReply = z.object({
    error: z.string().optional(),
    error_description: z.string().optional(),
})

const RefreshedUserToken = z.object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
    expires_in: z.coerce.number().optional(),
})

type RefreshRequest = Pick<RefreshOAuth2Request<CloudOAuth2ConnectionValue>, 'pieceName' | 'connectionValue'>

type SecretsServiceReply = {
    responseStatus?: number
    oauthError?: string
    oauthErrorDescription?: string
}

type ClaimWithCloudRequest = {
    pieceName: string
    code: string
    codeVerifier: string | undefined
    authorizationMethod: OAuth2AuthorizationMethod | undefined
    edition: string
    clientId: string
    tokenUrl: string
}
