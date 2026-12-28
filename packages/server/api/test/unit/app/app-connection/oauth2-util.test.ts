import { PropertyType } from '@activepieces/pieces-framework'
import { OAuth2GrantType } from '@activepieces/shared'
import { AxiosError, AxiosHeaders } from 'axios'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const mockGetOrThrow = vi.fn()
vi.mock('../../../../src/app/pieces/metadata/piece-metadata-service', () => ({
    pieceMetadataService: () => ({ getOrThrow: mockGetOrThrow }),
}))

const mockResolveString = vi.fn()
vi.mock('../../../../src/app/ee/secret-managers/secret-managers.service', () => ({
    secretManagersService: () => ({ resolveString: mockResolveString }),
}))

import { oauth2Util } from '../../../../src/app/app-connection/app-connection-service/oauth2/oauth2-util'

const util = oauth2Util({} as never)
const nowSeconds = Math.round(Date.now() / 1000)

function tokenEndpointError(data: unknown): AxiosError {
    const config = { headers: new AxiosHeaders() }
    return new AxiosError('stream has been aborted', AxiosError.ERR_BAD_RESPONSE, config, {}, {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data,
    })
}

function connectionWith({ claimedAt, expiresIn }: { claimedAt: number | string, expiresIn?: number | string }): never {
    return {
        access_token: 'token',
        refresh_token: 'refresh',
        claimed_at: claimedAt,
        expires_in: expiresIn,
        grant_type: OAuth2GrantType.AUTHORIZATION_CODE,
    } as never
}

describe('oauth2Util.isExpired', () => {
    beforeAll(() => {
        vi.useFakeTimers()
        vi.setSystemTime(nowSeconds * 1000)
    })

    afterAll(() => {
        vi.useRealTimers()
    })

    it('numeric expires_in 3600, claimed 2h ago → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds - 2 * 60 * 60, expiresIn: 3600 }))).toBe(true)
    })

    it('string expires_in "3600", claimed 2h ago → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds - 2 * 60 * 60, expiresIn: '3600' }))).toBe(true)
    })

    it('string expires_in "3600", freshly claimed → not expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds, expiresIn: '3600' }))).toBe(false)
    })

    it('missing expires_in falls back to 1h: claimed 2h ago → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds - 2 * 60 * 60 }))).toBe(true)
    })

    it('non-numeric expires_in falls back to 1h: claimed 2h ago → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds - 2 * 60 * 60, expiresIn: 'not-a-number' }))).toBe(true)
    })

    it('zero expires_in falls back to 1h: freshly claimed → not expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds, expiresIn: 0 }))).toBe(false)
    })

    it('negative expires_in falls back to 1h: freshly claimed → not expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds, expiresIn: '-5' }))).toBe(false)
    })

    it('infinite expires_in falls back to 1h: claimed 2h ago → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: nowSeconds - 2 * 60 * 60, expiresIn: '1e999' }))).toBe(true)
    })

    it('string claimed_at is coerced (would concatenate with expires_in otherwise) → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: String(nowSeconds - 2 * 60 * 60), expiresIn: 3600 }))).toBe(true)
    })

    it('non-numeric claimed_at is treated as epoch → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: 'not-a-number', expiresIn: 3600 }))).toBe(true)
    })

    it('infinite claimed_at is treated as epoch → expired', () => {
        expect(util.isExpired(connectionWith({ claimedAt: '1e999', expiresIn: 3600 }))).toBe(true)
    })
})

describe('oauth2Util.formatOAuth2Response', () => {
    it('normalizes a string expires_in from the token endpoint to a number', () => {
        const formatted = util.formatOAuth2Response({ access_token: 'token', expires_in: '3600' } as never)
        expect(formatted.expires_in).toBe(3600)
    })

    it('keeps a numeric expires_in as-is', () => {
        const formatted = util.formatOAuth2Response({ access_token: 'token', expires_in: 3600 } as never)
        expect(formatted.expires_in).toBe(3600)
    })

    it('drops a non-numeric expires_in so consumers fall back to the default lifetime', () => {
        const formatted = util.formatOAuth2Response({ access_token: 'token', expires_in: 'not-a-number' } as never)
        expect(formatted.expires_in).toBeUndefined()
    })

    it('drops zero, negative, and infinite expires_in', () => {
        expect(util.formatOAuth2Response({ access_token: 'token', expires_in: 0 } as never).expires_in).toBeUndefined()
        expect(util.formatOAuth2Response({ access_token: 'token', expires_in: '-5' } as never).expires_in).toBeUndefined()
        expect(util.formatOAuth2Response({ access_token: 'token', expires_in: '1e999' } as never).expires_in).toBeUndefined()
    })
})

describe('oauth2Util.isUserError', () => {
    it('treats a token-endpoint reply with no body as a non-user error instead of throwing', () => {
        expect(util.isUserError(tokenEndpointError(undefined))).toBe(false)
        expect(util.isUserError(tokenEndpointError(null))).toBe(false)
    })

    it('recognises invalid_grant as a user error', () => {
        expect(util.isUserError(tokenEndpointError({ error: 'invalid_grant' }))).toBe(true)
    })

    it('treats other OAuth2 error codes as non-user errors', () => {
        expect(util.isUserError(tokenEndpointError({ error: 'invalid_client' }))).toBe(false)
    })

    it('treats an axios error with no response as a non-user error', () => {
        expect(util.isUserError(new AxiosError('socket hang up', AxiosError.ECONNABORTED))).toBe(false)
    })
})

describe('oauth2Util.buildAuthorizationUrl', () => {
    it('omits scope from the authorize url rather than sending the literal placeholder when an optional scope prop is not provided', async () => {
        mockGetOrThrow.mockResolvedValue({
            auth: {
                type: PropertyType.OAUTH2,
                authUrl: 'https://as.example.com/authorize',
                tokenUrl: 'https://as.example.com/token',
                scope: ['{scopes}'],
                props: {
                    scopes: { required: false, displayName: 'Scopes' },
                },
            },
        })
        mockResolveString.mockResolvedValue('client-id')

        const result = await util.buildAuthorizationUrl({
            platformId: 'platform',
            pieceName: 'piece',
            clientId: 'client-id',
            redirectUrl: 'https://redirect',
            props: {},
        } as never)

        const url = new URL(result.authorizationUrl)
        expect(url.searchParams.has('scope')).toBe(false)
    })

    it('omits scope from the authorize url when the optional scope prop is only whitespace', async () => {
        mockGetOrThrow.mockResolvedValue({
            auth: {
                type: PropertyType.OAUTH2,
                authUrl: 'https://as.example.com/authorize',
                tokenUrl: 'https://as.example.com/token',
                scope: ['{scopes}'],
                props: {
                    scopes: { required: false, displayName: 'Scopes' },
                },
            },
        })
        mockResolveString.mockResolvedValue('client-id')

        const result = await util.buildAuthorizationUrl({
            platformId: 'platform',
            pieceName: 'piece',
            clientId: 'client-id',
            redirectUrl: 'https://redirect',
            props: { scopes: '   ' },
        } as never)

        const url = new URL(result.authorizationUrl)
        expect(url.searchParams.has('scope')).toBe(false)
    })
})

describe('oauth2Util.removeRefreshTokenAndClientSecret', () => {
    it('redacts the bot and the user refresh token and keeps the access tokens', () => {
        const connection = {
            value: {
                type: 'CLOUD_OAUTH2',
                access_token: 'bot',
                refresh_token: 'bot-refresh',
                data: { team: { id: 'T1' }, authed_user: { access_token: 'user', refresh_token: 'user-refresh' } },
            },
        } as never

        expect(util.removeRefreshTokenAndClientSecret(connection).value).toEqual({
            type: 'CLOUD_OAUTH2',
            access_token: 'bot',
            refresh_token: '(REDACTED)',
            data: { team: { id: 'T1' }, authed_user: { access_token: 'user', refresh_token: '(REDACTED)' } },
        })
    })
})
