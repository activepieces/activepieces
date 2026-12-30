import { apId } from '@activepieces/core-utils'
import { PieceAuth, Property } from '@activepieces/pieces-framework'
import { AppConnectionType, credentialPlaceholder, PackageType, PieceType, PrincipalType } from '@activepieces/shared'
import { FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { encryptUtils } from '../../../../src/app/helper/encryption'
import { pieceCache } from '../../../../src/app/pieces/metadata/piece-cache'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
import { createMockConnection, createMockPieceMetadata } from '../../../helpers/mocks'
import { createTestContext, TestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

const PROXY_SECRET = 'credential-proxy-integration-secret'
const DEFAULT_JOB_ID = apId()

let app: FastifyInstance

beforeAll(async () => {
    app = await setupTestEnvironment()
    process.env['AP_CREDENTIAL_PROXY_SECRET'] = PROXY_SECRET
})

afterAll(async () => {
    delete process.env['AP_CREDENTIAL_PROXY_SECRET']
    await teardownTestEnvironment()
})

describe('Credential proxy', () => {
    describe('GET /v1/worker/app-connections/:externalId', () => {
        it('returns the raw value when the proxy is not configured', async () => {
            delete process.env['AP_CREDENTIAL_PROXY_SECRET']
            const ctx = await createTestContext(app)
            const externalId = await saveSecretTextConnection({ ctx, secret: 'plain-secret' })

            const response = await fetchAsEngine({ ctx, externalId })

            process.env['AP_CREDENTIAL_PROXY_SECRET'] = PROXY_SECRET
            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().value.secret_text).toBe('plain-secret')
        })

        it('replaces the secret with a placeholder that the proxy can resolve', async () => {
            const ctx = await createTestContext(app)
            const externalId = await saveSecretTextConnection({ ctx, secret: 'real-secret' })

            const response = await fetchAsEngine({ ctx, externalId })

            expect(response.statusCode).toBe(StatusCodes.OK)
            const placeholder: string = response.json().value.secret_text
            const [ref] = credentialPlaceholder.parse(placeholder)
            expect(ref.placeholder).toBe(placeholder)

            const resolved = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(resolved.statusCode).toBe(StatusCodes.OK)
            expect(resolved.json()).toMatchObject({
                grantId: ref.grantId,
                fields: [{ index: ref.fieldIndex, value: 'real-secret' }],
            })
        })

        it('returns the real value for a piece that signs locally or speaks a non-HTTP protocol', async () => {
            const ctx = await createTestContext(app)
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id], pieceName: '@activepieces/piece-postgres' }, ctx.user.id)
            await db.save('app_connection', {
                ...connection,
                value: await encryptUtils.encryptObject({ type: AppConnectionType.SECRET_TEXT, secret_text: 'real-secret' }),
            })

            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().value.secret_text).toBe('real-secret')
        })

        it('reuses the grant for the same job and mints a new one for another job', async () => {
            const ctx = await createTestContext(app)
            const externalId = await saveSecretTextConnection({ ctx, secret: 's' })
            const jobId = apId()

            const first = await fetchAsEngine({ ctx, externalId, jobId })
            const second = await fetchAsEngine({ ctx, externalId, jobId })
            const otherJob = await fetchAsEngine({ ctx, externalId, jobId: apId() })

            expect(first.json().value.secret_text).toBe(second.json().value.secret_text)
            expect(otherJob.json().value.secret_text).not.toBe(first.json().value.secret_text)
        })

        it('keeps the basic-auth username and placeholders only the password', async () => {
            const ctx = await createTestContext(app)
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id] }, ctx.user.id)
            await db.save('app_connection', {
                ...connection,
                type: AppConnectionType.BASIC_AUTH,
                value: await encryptUtils.encryptObject({ type: AppConnectionType.BASIC_AUTH, username: 'alice', password: 'hunter2' }),
            })

            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })

            const value = response.json().value
            expect(value.username).toBe('alice')
            expect(credentialPlaceholder.containsAny(value.password)).toBe(true)
            const [ref] = credentialPlaceholder.parse(value.password)
            const resolved = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(resolved.json().fields).toEqual([{ index: 0, value: 'hunter2' }])
        })

        it('placeholders only the custom-auth props declared secret', async () => {
            const ctx = await createTestContext(app)
            const piece = createMockPieceMetadata({
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
                auth: PieceAuth.CustomAuth({
                    required: true,
                    props: {
                        base_url: Property.ShortText({ displayName: 'Base URL', required: true }),
                        signing_secret: PieceAuth.SecretText({ displayName: 'Signing secret', required: true }),
                        api_key: Property.ShortText({ displayName: 'API key', required: true }),
                        workspace: Property.ShortText({ displayName: 'Workspace', required: true }),
                    },
                }),
            })
            await db.save('piece_metadata', piece)
            await pieceCache(app.log).setup()
            const connection = createMockConnection({
                platformId: ctx.platform.id,
                projectIds: [ctx.project.id],
                pieceName: piece.name,
                pieceVersion: piece.version,
            }, ctx.user.id)
            await db.save('app_connection', {
                ...connection,
                type: AppConnectionType.CUSTOM_AUTH,
                value: await encryptUtils.encryptObject({
                    type: AppConnectionType.CUSTOM_AUTH,
                    props: { base_url: 'https://acme.example.com/api', signing_secret: 'shh', api_key: 'k-1', workspace: 'acme', legacy_token: 'old' },
                }),
            })

            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })

            const props = response.json().value.props
            expect(props.base_url).toBe('https://acme.example.com/api')
            expect(props.workspace).toBe('acme')
            expect(props.api_key).toBe('k-1')
            expect(props.legacy_token).toBe('old')
            expect(credentialPlaceholder.containsAny(props.signing_secret)).toBe(true)
            const [ref] = credentialPlaceholder.parse(props.signing_secret)
            const resolved = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(resolved.json()).toMatchObject({ pieceName: piece.name })
            expect(resolved.json().fields).toEqual([{ index: 0, value: 'shh' }])
        })
        it('placeholders every OAuth2 token copy and redacts the refresh token copies', async () => {
            const ctx = await createTestContext(app)
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id] }, ctx.user.id)
            await db.save('app_connection', {
                ...connection,
                type: AppConnectionType.CLOUD_OAUTH2,
                value: await encryptUtils.encryptObject({
                    type: AppConnectionType.CLOUD_OAUTH2,
                    client_id: 'client',
                    token_type: 'Bearer',
                    access_token: 'live-token',
                    refresh_token: 'live-refresh',
                    claimed_at: Math.round(Date.now() / 1000),
                    expires_in: 3600,
                    scope: '',
                    token_url: 'https://auth.example.com/token',
                    data: { access_token: 'live-token', refresh_token: 'live-refresh', id_token: 'header.claims.signature', instance_url: 'https://acme.example.com', authed_user: { id: 'U1', access_token: 'live-user-token' } },
                }),
            })

            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })

            const value = response.json().value
            expect(credentialPlaceholder.containsAny(value.access_token)).toBe(true)
            expect(value.data.access_token).toBe(value.access_token)
            expect(value.data.id_token).toBe('header.claims.signature')
            expect(credentialPlaceholder.containsAny(value.data.authed_user.access_token)).toBe(true)
            expect(value.data.authed_user.id).toBe('U1')
            expect(value.refresh_token).toBe('(REDACTED)')
            expect(value.data.refresh_token).toBe('(REDACTED)')
            expect(value.data.instance_url).toBe('https://acme.example.com')
            expect(JSON.stringify(value)).not.toContain('live-')
            const [ref] = credentialPlaceholder.parse(value.access_token)
            const resolved = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(resolved.json().fields).toEqual([{ index: 0, value: 'live-token' }, { index: 1, value: 'live-user-token' }])

            await db.save('app_connection', {
                ...connection,
                type: AppConnectionType.CLOUD_OAUTH2,
                value: await encryptUtils.encryptObject({
                    type: AppConnectionType.CLOUD_OAUTH2,
                    client_id: 'client',
                    token_type: 'Bearer',
                    access_token: 'refreshed-token',
                    refresh_token: 'live-refresh',
                    claimed_at: Math.round(Date.now() / 1000),
                    expires_in: 3600,
                    scope: '',
                    token_url: 'https://auth.example.com/token',
                    data: { instance_url: 'https://acme.example.com', authed_user: { id: 'U1', access_token: 'live-user-token' } },
                }),
            })
            const afterRefresh = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(afterRefresh.statusCode).toBe(StatusCodes.OK)
            expect(afterRefresh.json().fields).toEqual([{ index: 0, value: 'refreshed-token' }, { index: 1, value: 'live-user-token' }])
        })

        it('serves an OAuth2 connection whose value has no data object', async () => {
            const ctx = await createTestContext(app)
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id] }, ctx.user.id)
            await saveOAuth2({ connection, accessToken: 'no-data-token', data: null })

            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(credentialPlaceholder.containsAny(response.json().value.access_token)).toBe(true)
            expect(response.json().value.data).toBeNull()
        })

        it('keeps resolving the fields that are still secret when a refresh drops or reorders nested tokens', async () => {
            const ctx = await createTestContext(app)
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id] }, ctx.user.id)
            await saveOAuth2({ connection, accessToken: 'first', data: { a: { access_token: 'a-1' }, b: { access_token: 'b-1' }, user: { access_token: 'user-1' } } })
            const value = (await fetchAsEngine({ ctx, externalId: connection.externalId })).json().value
            const [main] = credentialPlaceholder.parse(value.access_token)
            const [a] = credentialPlaceholder.parse(value.data.a.access_token)
            const [b] = credentialPlaceholder.parse(value.data.b.access_token)

            await saveOAuth2({ connection, accessToken: 'second', data: { b: { access_token: 'b-2' }, a: { access_token: 'a-2' } } })
            const resolved = await resolveAsProxy({ ctx, grantId: main.grantId })

            expect(resolved.statusCode).toBe(StatusCodes.OK)
            expect(resolved.json().fields).toEqual(expect.arrayContaining([
                { index: main.fieldIndex, value: 'second' },
                { index: a.fieldIndex, value: 'a-2' },
                { index: b.fieldIndex, value: 'b-2' },
            ]))
            expect(resolved.json().fields).toHaveLength(3)
        })

        it('follows the live connection when it is reconnected under the same external id', async () => {
            const ctx = await createTestContext(app)
            const piece = createMockPieceMetadata({
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
                auth: PieceAuth.CustomAuth({
                    required: true,
                    props: {
                        base_url: Property.ShortText({ displayName: 'Base URL', required: true }),
                        api_key: PieceAuth.SecretText({ displayName: 'API key', required: true }),
                    },
                }),
            })
            await db.save('piece_metadata', piece)
            await pieceCache(app.log).setup()
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id], pieceName: piece.name, pieceVersion: piece.version }, ctx.user.id)
            const saveCustomAuth = async (props: Record<string, string>) => db.save('app_connection', {
                ...connection,
                type: AppConnectionType.CUSTOM_AUTH,
                value: await encryptUtils.encryptObject({ type: AppConnectionType.CUSTOM_AUTH, props }),
            })
            await saveCustomAuth({ base_url: 'https://old.example.com', api_key: 'old-key' })
            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })
            const [ref] = credentialPlaceholder.parse(response.json().value.props.api_key)

            await saveCustomAuth({ base_url: 'https://new.example.com', api_key: 'new-key' })
            const reconnected = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(reconnected.statusCode).toBe(StatusCodes.OK)
            expect(reconnected.json()).toMatchObject({ fields: [{ index: 0, value: 'new-key' }] })

            await db.save('app_connection', {
                ...connection,
                type: AppConnectionType.SECRET_TEXT,
                value: await encryptUtils.encryptObject({ type: AppConnectionType.SECRET_TEXT, secret_text: 'other-shape' }),
            })
            const reshaped = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(reshaped.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('treats an empty proxy secret as not configured', async () => {
            process.env['AP_CREDENTIAL_PROXY_SECRET'] = '  '
            const ctx = await createTestContext(app)
            const externalId = await saveSecretTextConnection({ ctx, secret: 'plain-secret' })

            const response = await fetchAsEngine({ ctx, externalId })
            const resolved = await app.inject({
                method: 'POST',
                url: '/api/v1/credential-proxy/grants/resolve',
                headers: { authorization: 'Bearer apcp_' },
                body: { grantId: apId(), engineToken: 'any' },
            })

            process.env['AP_CREDENTIAL_PROXY_SECRET'] = PROXY_SECRET
            expect(response.json().value.secret_text).toBe('plain-secret')
            expect(resolved.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        })
    })

    describe('GET /v1/worker/variables/:name', () => {
        it('returns the variable value unchanged while the proxy is on', async () => {
            const ctx = await createTestContext(app)
            const created = await ctx.post('/v1/variables', { projectId: ctx.project.id, name: 'environment', value: 'prod' })
            expect(created.statusCode).toBe(StatusCodes.CREATED)
            const engineToken = await engineTokenFor({ ctx })

            const response = await app.inject({
                method: 'GET',
                url: '/api/v1/worker/variables/environment',
                headers: { authorization: `Bearer ${engineToken}` },
            })

            expect(response.statusCode).toBe(StatusCodes.OK)
            expect(response.json().value).toBe('prod')
        })
    })

    describe('POST /v1/credential-proxy/grants/resolve', () => {
        it('rejects a wrong proxy secret', async () => {
            const response = await app.inject({
                method: 'POST',
                url: '/api/v1/credential-proxy/grants/resolve',
                headers: { authorization: 'Bearer apcp_not-the-secret' },
                body: { grantId: apId(), engineToken: 'any' },
            })
            expect(response.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        })

        it('rejects engine and user tokens', async () => {
            const ctx = await createTestContext(app)
            const engineToken = await engineTokenFor({ ctx })

            const asEngine = await app.inject({
                method: 'POST',
                url: '/api/v1/credential-proxy/grants/resolve',
                headers: { authorization: `Bearer ${engineToken}` },
                body: { grantId: apId(), engineToken: 'any' },
            })
            const asUser = await ctx.post('/v1/credential-proxy/grants/resolve', { grantId: apId(), engineToken: 'any' })

            expect(asEngine.statusCode).toBe(StatusCodes.FORBIDDEN)
            expect(asUser.statusCode).toBe(StatusCodes.FORBIDDEN)
        })

        it('rejects a JWT forged with the credential proxy principal type', async () => {
            const forged = await generateMockToken({ id: apId(), type: PrincipalType.CREDENTIAL_PROXY })

            const response = await app.inject({
                method: 'POST',
                url: '/api/v1/credential-proxy/grants/resolve',
                headers: { authorization: `Bearer ${forged}` },
                body: { grantId: apId(), engineToken: 'any' },
            })

            expect(response.statusCode).toBe(StatusCodes.UNAUTHORIZED)
        })

        it('resolves a grant only with the engine token of the job it was issued to', async () => {
            const ctx = await createTestContext(app)
            const otherProject = await createTestContext(app)
            const externalId = await saveSecretTextConnection({ ctx, secret: 'job-bound' })
            const jobId = apId()
            const [{ grantId }] = credentialPlaceholder.parse((await fetchAsEngine({ ctx, externalId, jobId })).json().value.secret_text)
            const workerToken = await generateMockToken({ id: jobId, type: PrincipalType.WORKER })

            const sameJob = await resolveAsProxy({ ctx, grantId, jobId })
            const refused = await Promise.all([
                resolveAsProxy({ ctx, grantId, jobId: apId() }),
                resolveAsProxy({ ctx: otherProject, grantId, jobId }),
                resolveAsProxy({ ctx, grantId, engineToken: workerToken }),
                resolveAsProxy({ ctx, grantId, engineToken: 'not-a-token' }),
            ])

            expect(sameJob.statusCode).toBe(StatusCodes.OK)
            expect(refused.map(({ statusCode }) => statusCode)).toEqual(Array(4).fill(StatusCodes.NOT_FOUND))
        })

        it('resolves a grant with the hosts stored on its connection, read live', async () => {
            const ctx = await createTestContext(app)
            const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id] }, ctx.user.id)
            await db.save('app_connection', {
                ...connection,
                value: await encryptUtils.encryptObject({ type: AppConnectionType.SECRET_TEXT, secret_text: 'real-secret' }),
            })
            const response = await fetchAsEngine({ ctx, externalId: connection.externalId })
            const [ref] = credentialPlaceholder.parse(response.json().value.secret_text)

            const withoutHosts = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(withoutHosts.json()).toMatchObject({ connectionExternalId: connection.externalId, allowedHosts: [] })

            await db.update('app_connection', connection.id, { allowedHosts: ['api.example.com'] })
            const withHosts = await resolveAsProxy({ ctx, grantId: ref.grantId })
            expect(withHosts.json()).toMatchObject({ allowedHosts: ['api.example.com'] })
        })

        it('returns 404 for an unknown grant', async () => {
            const response = await resolveAsProxy({ ctx: await createTestContext(app), grantId: apId() })
            expect(response.statusCode).toBe(StatusCodes.NOT_FOUND)
        })
    })
})

async function saveSecretTextConnection({ ctx, secret }: { ctx: TestContext, secret: string }): Promise<string> {
    const connection = createMockConnection({ platformId: ctx.platform.id, projectIds: [ctx.project.id] }, ctx.user.id)
    await db.save('app_connection', {
        ...connection,
        value: await encryptUtils.encryptObject({ type: AppConnectionType.SECRET_TEXT, secret_text: secret }),
    })
    return connection.externalId
}

async function engineTokenFor({ ctx, jobId }: { ctx: TestContext, jobId?: string }): Promise<string> {
    return generateMockToken({
        type: PrincipalType.ENGINE,
        id: jobId ?? DEFAULT_JOB_ID,
        projectId: ctx.project.id,
        platform: { id: ctx.platform.id },
    })
}

async function fetchAsEngine({ ctx, externalId, jobId }: { ctx: TestContext, externalId: string, jobId?: string }): Promise<Awaited<ReturnType<FastifyInstance['inject']>>> {
    return app.inject({
        method: 'GET',
        url: `/api/v1/worker/app-connections/${externalId}`,
        headers: { authorization: `Bearer ${await engineTokenFor({ ctx, jobId })}` },
    })
}

async function resolveAsProxy({ ctx, grantId, jobId, engineToken }: { ctx: TestContext, grantId: string, jobId?: string, engineToken?: string }): Promise<Awaited<ReturnType<FastifyInstance['inject']>>> {
    return app.inject({
        method: 'POST',
        url: '/api/v1/credential-proxy/grants/resolve',
        headers: { authorization: `Bearer apcp_${PROXY_SECRET}` },
        body: { grantId, engineToken: engineToken ?? await engineTokenFor({ ctx, jobId }) },
    })
}

async function saveOAuth2({ connection, accessToken, data }: { connection: ReturnType<typeof createMockConnection>, accessToken: string, data: Record<string, unknown> | null }): Promise<void> {
    await db.save('app_connection', {
        ...connection,
        type: AppConnectionType.CLOUD_OAUTH2,
        value: await encryptUtils.encryptObject({
            type: AppConnectionType.CLOUD_OAUTH2,
            client_id: 'client',
            token_type: 'Bearer',
            access_token: accessToken,
            refresh_token: 'refresh',
            claimed_at: Math.round(Date.now() / 1000),
            expires_in: 3600,
            scope: '',
            token_url: 'https://auth.example.com/token',
            data,
        }),
    })
}
