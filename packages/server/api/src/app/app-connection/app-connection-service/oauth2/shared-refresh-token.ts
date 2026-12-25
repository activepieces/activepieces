import { isNil } from '@activepieces/core-utils'
import { AppConnectionType, AppConnectionValue, CloudOAuth2ConnectionValue } from '@activepieces/shared'
import { encryptUtils } from '../../../helper/encryption'

export const sharedRefreshToken = {
    hashes: async (value: AppConnectionValue): Promise<string[]> => {
        if (value.type !== AppConnectionType.CLOUD_OAUTH2) {
            return []
        }
        const refreshTokens = [value.refresh_token, userTokenOf(value)?.refresh_token].filter((token): token is string => !isNil(token) && token !== '')
        const hashes = await Promise.all(refreshTokens.map((token) => encryptUtils.hmacString(token)))
        return hashes.sort()
    },
    userTokenOf,
    applyRefresh: ({ value, before, after }: ApplyRefreshParams): CloudOAuth2ConnectionValue => {
        const renewals = [
            { oldRefreshToken: before.refresh_token, renewed: after },
            { oldRefreshToken: userTokenOf(before)?.refresh_token, renewed: userTokenOf(after) },
        ]
        const userToken = userTokenOf(value)
        return {
            ...value,
            ...renewedToken({ refreshToken: value.refresh_token, renewals }),
            ...(isNil(userToken) ? {} : { data: { ...value.data, authed_user: { ...userToken, ...renewedToken({ refreshToken: userToken.refresh_token, renewals }) } } }),
        }
    },
}

function userTokenOf(value: CloudOAuth2ConnectionValue): UserToken | undefined {
    const userToken: UserToken | undefined = value.data?.authed_user
    return isNil(userToken) ? undefined : { ...userToken, claimed_at: userToken.claimed_at ?? value.claimed_at }
}

function renewedToken({ refreshToken, renewals }: RenewedTokenParams): Partial<Token> {
    const renewed = renewals.find(({ oldRefreshToken }) => !isNil(refreshToken) && oldRefreshToken === refreshToken)?.renewed
    if (isNil(renewed)) {
        return {}
    }
    const { access_token, refresh_token, expires_in, claimed_at } = renewed
    return { access_token, refresh_token, expires_in, claimed_at }
}

type Token = Pick<CloudOAuth2ConnectionValue, 'access_token' | 'refresh_token' | 'expires_in' | 'claimed_at'>

type UserToken = Pick<Token, 'access_token' | 'claimed_at'> & Partial<Token>

type Renewal = {
    oldRefreshToken: string | undefined
    renewed: UserToken | undefined
}

type RenewedTokenParams = {
    refreshToken: string | undefined
    renewals: Renewal[]
}

type ApplyRefreshParams = {
    value: CloudOAuth2ConnectionValue
    before: CloudOAuth2ConnectionValue
    after: CloudOAuth2ConnectionValue
}
