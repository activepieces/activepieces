import { apId } from '@activepieces/core-utils'
import { AppConnectionScope, AppConnectionStatus, AppConnectionType, PackageType, PieceType, PLACEHOLDER_CONNECTION_TYPE, PrincipalType } from '@activepieces/shared'
import { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { StatusCodes } from 'http-status-codes'
import { encryptUtils } from '../../../../src/app/helper/encryption'
import { pieceMetadataService } from '../../../../src/app/pieces/metadata/piece-metadata-service'
import { generateMockToken } from '../../../helpers/auth'
import { db } from '../../../helpers/db'
import { describeWithAuth } from '../../../helpers/describe-with-auth'
import {
    createMockConnection,
    createMockPieceMetadata,
} from '../../../helpers/mocks'
import { createTestContext } from '../../../helpers/test-context'
import { setupTestEnvironment, teardownTestEnvironment } from '../../../helpers/test-setup'

let app: FastifyInstance | null = null
let mockLog: FastifyBaseLogger

beforeAll(async () => {
    app = await setupTestEnvironment()
    mockLog = app!.log!
})

afterAll(async () => {
    await teardownTestEnvironment()
})

describe('AppConnection CE API', () => {
    describeWithAuth('POST /v1/app-connections (Create)', () => app!, (setup) => {
        it('should create a SECRET_TEXT connection', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const response = await ctx.post('/v1/app-connections', {
                externalId: 'test-secret-connection',
                displayName: 'Test Secret Connection',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'my-secret',
                },
                pieceVersion: mockPiece.version,
            })

            expect(response?.statusCode).toBe(StatusCodes.CREATED)
            const body = response?.json()
            expect(body.displayName).toBe('Test Secret Connection')
            expect(body.pieceName).toBe(mockPiece.name)
            expect(body.externalId).toBe('test-secret-connection')
            expect(body.value).toBeUndefined()
        })

        it('should create a NO_AUTH connection', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const response = await ctx.post('/v1/app-connections', {
                externalId: 'test-no-auth-connection',
                displayName: 'Test No Auth',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.NO_AUTH,
                value: {
                    type: AppConnectionType.NO_AUTH,
                },
                pieceVersion: mockPiece.version,
            })

            expect(response?.statusCode).toBe(StatusCodes.CREATED)
            const body = response?.json()
            expect(body.displayName).toBe('Test No Auth')
        })

        it('should create a placeholder connection with status MISSING', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const response = await ctx.post('/v1/app-connections', {
                externalId: 'test-placeholder-connection',
                displayName: 'Placeholder Slack',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: PLACEHOLDER_CONNECTION_TYPE,
                pieceVersion: mockPiece.version,
            })

            expect(response?.statusCode).toBe(StatusCodes.CREATED)
            const body = response?.json()
            expect(body.displayName).toBe('Placeholder Slack')
            expect(body.type).toBe(AppConnectionType.NO_AUTH)
            expect(body.status).toBe(AppConnectionStatus.MISSING)
            expect(body.pieceName).toBe(mockPiece.name)
            expect(body.externalId).toBe('test-placeholder-connection')
        })

        it('should not overwrite an active connection with a placeholder', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const active = await ctx.post('/v1/app-connections', {
                externalId: 'placeholder-no-clobber',
                displayName: 'Active Secret',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'real-secret',
                },
                pieceVersion: mockPiece.version,
            })
            expect(active?.statusCode).toBe(StatusCodes.CREATED)
            const activeBody = active?.json()
            expect(activeBody.status).toBe(AppConnectionStatus.ACTIVE)
            expect(activeBody.type).toBe(AppConnectionType.SECRET_TEXT)

            const placeholder = await ctx.post('/v1/app-connections', {
                externalId: 'placeholder-no-clobber',
                displayName: 'Should Not Win',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: PLACEHOLDER_CONNECTION_TYPE,
                pieceVersion: mockPiece.version,
            })
            expect(placeholder?.statusCode).toBe(StatusCodes.CREATED)
            const placeholderBody = placeholder?.json()
            expect(placeholderBody.id).toBe(activeBody.id)
            expect(placeholderBody.status).toBe(AppConnectionStatus.ACTIVE)
            expect(placeholderBody.type).toBe(AppConnectionType.SECRET_TEXT)
            expect(placeholderBody.displayName).toBe('Active Secret')
        })

        it('should transition a placeholder to ACTIVE on real upsert', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const placeholder = await ctx.post('/v1/app-connections', {
                externalId: 'placeholder-fill-in',
                displayName: 'Pending',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: PLACEHOLDER_CONNECTION_TYPE,
                pieceVersion: mockPiece.version,
            })
            expect(placeholder?.statusCode).toBe(StatusCodes.CREATED)
            const placeholderId = placeholder?.json().id

            const filled = await ctx.post('/v1/app-connections', {
                externalId: 'placeholder-fill-in',
                displayName: 'Filled In',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'real-secret',
                },
                pieceVersion: mockPiece.version,
            })
            expect(filled?.statusCode).toBe(StatusCodes.CREATED)
            const filledBody = filled?.json()
            expect(filledBody.id).toBe(placeholderId)
            expect(filledBody.type).toBe(AppConnectionType.SECRET_TEXT)
            expect(filledBody.status).toBe(AppConnectionStatus.ACTIVE)
            expect(filledBody.displayName).toBe('Filled In')
        })

        it('should upsert on duplicate externalId', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const createPayload = {
                externalId: 'upsert-test-connection',
                displayName: 'First Name',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'secret1',
                },
                pieceVersion: mockPiece.version,
            }

            const first = await ctx.post('/v1/app-connections', createPayload)
            expect(first?.statusCode).toBe(StatusCodes.CREATED)
            const firstId = first?.json().id

            const second = await ctx.post('/v1/app-connections', {
                ...createPayload,
                displayName: 'Second Name',
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'secret2',
                },
            })
            expect(second?.statusCode).toBe(StatusCodes.CREATED)
            const secondBody = second?.json()
            expect(secondBody.id).toBe(firstId)
            expect(secondBody.displayName).toBe('Second Name')
        })
    })

    describeWithAuth('POST /v1/app-connections/:id (Update)', () => app!, (setup) => {
        it('should update display name', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const createResponse = await ctx.post('/v1/app-connections', {
                externalId: 'update-test-connection',
                displayName: 'Original Name',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'my-secret',
                },
                pieceVersion: mockPiece.version,
            })
            const connectionId = createResponse?.json().id

            const updateResponse = await ctx.post(`/v1/app-connections/${connectionId}`, {
                displayName: 'Updated Name',
            })

            expect(updateResponse?.statusCode).toBe(StatusCodes.OK)
            expect(updateResponse?.json().displayName).toBe('Updated Name')
        })

        it('should return 404 for non-existent connection', async () => {
            const ctx = await setup()
            const nonExistentId = apId()

            const response = await ctx.post(`/v1/app-connections/${nonExistentId}`, {
                displayName: 'Updated Name',
            })

            expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        })
    })

    describeWithAuth('GET /v1/app-connections (List)', () => app!, (setup) => {
        it('should list connections', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            await ctx.post('/v1/app-connections', {
                externalId: 'list-test-connection',
                displayName: 'Test Connection',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: {
                    type: AppConnectionType.SECRET_TEXT,
                    secret_text: 'my-secret',
                },
                pieceVersion: mockPiece.version,
            })

            const response = await ctx.get('/v1/app-connections', {
                projectId: ctx.project.id,
            })

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            expect(body.data.length).toBeGreaterThanOrEqual(1)
        })

        it('should filter by pieceName', async () => {
            const ctx = await setup()

            const mockPieceA = createMockPieceMetadata({
                name: 'piece-a-filter',
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            const mockPieceB = createMockPieceMetadata({
                name: 'piece-b-filter',
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', [mockPieceA, mockPieceB])
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPieceA)

            await ctx.post('/v1/app-connections', {
                externalId: 'filter-a',
                displayName: 'Connection A',
                pieceName: mockPieceA.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                pieceVersion: mockPieceA.version,
            })

            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPieceB)

            await ctx.post('/v1/app-connections', {
                externalId: 'filter-b',
                displayName: 'Connection B',
                pieceName: mockPieceB.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                pieceVersion: mockPieceB.version,
            })

            const response = await ctx.get('/v1/app-connections', {
                projectId: ctx.project.id,
                pieceName: mockPieceA.name,
            })

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            expect(body.data).toHaveLength(1)
            expect(body.data[0].pieceName).toBe(mockPieceA.name)
        })

        it('should return connections of every piece when pieceName has several values', async () => {
            const ctx = await setup()
            const pieces = ['piece-multi-a', 'piece-multi-b', 'piece-multi-c'].map((name) => createMockPieceMetadata({
                name,
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            }))
            await db.save('piece_metadata', pieces)
            for (const piece of pieces) {
                pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(piece)
                await ctx.post('/v1/app-connections', {
                    externalId: `multi-${piece.name}`,
                    displayName: piece.name,
                    pieceName: piece.name,
                    projectId: ctx.project.id,
                    type: AppConnectionType.SECRET_TEXT,
                    value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                    pieceVersion: piece.version,
                })
            }

            const response = await ctx.get('/v1/app-connections', {
                projectId: ctx.project.id,
                pieceName: ['piece-multi-a', 'piece-multi-b'],
            })

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const returnedPieceNames = response?.json().data.map((connection: { pieceName: string }) => connection.pieceName)
            expect(returnedPieceNames).toHaveLength(2)
            expect(returnedPieceNames).toEqual(expect.arrayContaining(['piece-multi-a', 'piece-multi-b']))
        })
    })

    describeWithAuth('GET /v1/platform-app-connections (List)', () => app!, (setup) => {
        it('should return connections of every piece when pieceName has several values', async () => {
            const ctx = await setup()
            const pieces = ['platform-multi-a', 'platform-multi-b', 'platform-multi-c'].map((name) => createMockPieceMetadata({
                name,
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            }))
            await db.save('piece_metadata', pieces)
            for (const piece of pieces) {
                pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(piece)
                await ctx.post('/v1/app-connections', {
                    externalId: `platform-${piece.name}`,
                    displayName: piece.name,
                    pieceName: piece.name,
                    projectId: ctx.project.id,
                    type: AppConnectionType.SECRET_TEXT,
                    value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                    pieceVersion: piece.version,
                })
            }

            const response = await ctx.get('/v1/platform-app-connections', {
                pieceName: ['platform-multi-a', 'platform-multi-b'],
            })

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const returnedPieceNames = response?.json().data.map((connection: { pieceName: string }) => connection.pieceName)
            expect(returnedPieceNames).toHaveLength(2)
            expect(returnedPieceNames).toEqual(expect.arrayContaining(['platform-multi-a', 'platform-multi-b']))
        })
    })

    describeWithAuth('GET /v1/app-connections/:id', () => app!, (setup) => {
        it('should get a connection by id without sensitive data', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const createResponse = await ctx.post('/v1/app-connections', {
                externalId: 'get-by-id-test',
                displayName: 'Get Me',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: { type: AppConnectionType.SECRET_TEXT, secret_text: 'my-secret' },
                pieceVersion: mockPiece.version,
            })
            const connectionId = createResponse?.json().id

            const response = await ctx.get(`/v1/app-connections/${connectionId}`)

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            expect(body.id).toBe(connectionId)
            expect(body.externalId).toBe('get-by-id-test')
            expect(body.value).toBeUndefined()
            expect(body.flowIds).toEqual([])
        })

        it('should return 404 for a non-existent connection', async () => {
            const ctx = await setup()

            const response = await ctx.get(`/v1/app-connections/${apId()}`)

            expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        })
    })

    describe('GET /v1/worker/app-connections/:externalId', () => {
        it('redacts the client secret and refresh token of an OAuth2 connection before handing it to the engine', async () => {
            const ctx = await createTestContext(app!)
            const connection = createMockConnection({
                platformId: ctx.platform.id,
                projectIds: [ctx.project.id],
                externalId: 'oauth2-for-engine',
            }, ctx.user.id)
            await db.save('app_connection', {
                ...connection,
                type: AppConnectionType.OAUTH2,
                value: await encryptUtils.encryptObject({
                    type: AppConnectionType.OAUTH2,
                    client_id: 'client-id',
                    client_secret: 'client-secret',
                    redirect_url: 'https://example.com/redirect',
                    token_type: 'Bearer',
                    access_token: 'access-token',
                    refresh_token: 'refresh-token',
                    claimed_at: Math.round(Date.now() / 1000),
                    expires_in: 3600,
                    scope: '',
                    token_url: 'https://example.com/token',
                    data: {},
                }),
            })
            const engineToken = await generateMockToken({
                type: PrincipalType.ENGINE,
                id: apId(),
                projectId: ctx.project.id,
                platform: { id: ctx.platform.id },
            })

            const response = await app!.inject({
                method: 'GET',
                url: '/api/v1/worker/app-connections/oauth2-for-engine',
                headers: { authorization: `Bearer ${engineToken}` },
            })

            expect(response.statusCode).toBe(StatusCodes.OK)
            const value = response.json().value
            expect(value.access_token).toBe('access-token')
            expect(value.client_secret).toBe('(REDACTED)')
            expect(value.refresh_token).toBe('(REDACTED)')
        })
    })

    describe('GET /v1/app-connections (Isolation)', () => {
        it('should isolate connections between projects', async () => {
            const ctx1 = await createTestContext(app!)
            const ctx2 = await createTestContext(app!)

            const mockPiece = createMockPieceMetadata({
                platformId: ctx1.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            await ctx1.post('/v1/app-connections', {
                externalId: 'isolation-test',
                displayName: 'Project 1 Connection',
                pieceName: mockPiece.name,
                projectId: ctx1.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                pieceVersion: mockPiece.version,
            })

            const response = await ctx2.get('/v1/app-connections', {
                projectId: ctx2.project.id,
            })

            expect(response?.statusCode).toBe(StatusCodes.OK)
            const body = response?.json()
            const ids = body.data.map((c: Record<string, string>) => c.externalId)
            expect(ids).not.toContain('isolation-test')
        })

        it('should not get a connection from another project', async () => {
            const ctx1 = await createTestContext(app!)
            const ctx2 = await createTestContext(app!)

            const mockPiece = createMockPieceMetadata({
                platformId: ctx1.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const createResponse = await ctx1.post('/v1/app-connections', {
                externalId: 'cross-project-get',
                displayName: 'Project 1 Connection',
                pieceName: mockPiece.name,
                projectId: ctx1.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                pieceVersion: mockPiece.version,
            })
            const connectionId = createResponse?.json().id

            const response = await ctx2.get(`/v1/app-connections/${connectionId}`)

            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)
        })
    })

    describeWithAuth('DELETE /v1/app-connections/:id', () => app!, (setup) => {
        it('should delete a connection', async () => {
            const ctx = await setup()

            const mockPiece = createMockPieceMetadata({
                platformId: ctx.platform.id,
                packageType: PackageType.REGISTRY,
                pieceType: PieceType.OFFICIAL,
            })
            await db.save('piece_metadata', mockPiece)
            pieceMetadataService(mockLog).getOrThrow = vi.fn().mockResolvedValue(mockPiece)

            const createResponse = await ctx.post('/v1/app-connections', {
                externalId: 'delete-test',
                displayName: 'Delete Me',
                pieceName: mockPiece.name,
                projectId: ctx.project.id,
                type: AppConnectionType.SECRET_TEXT,
                value: { type: AppConnectionType.SECRET_TEXT, secret_text: 's' },
                pieceVersion: mockPiece.version,
            })
            const connectionId = createResponse?.json().id

            const response = await ctx.delete(`/v1/app-connections/${connectionId}`)

            expect(response?.statusCode).toBe(StatusCodes.NO_CONTENT)
        })

        it('should return 404 for non-existent connection', async () => {
            const ctx = await setup()
            const nonExistentId = apId()

            const response = await ctx.delete(`/v1/app-connections/${nonExistentId}`)

            expect(response?.statusCode).toBe(StatusCodes.NOT_FOUND)
        })

        it('should not delete a platform-scoped connection from the project route', async () => {
            const ctx = await setup()

            const platformConnection = {
                ...createMockConnection({
                    platformId: ctx.platform.id,
                    projectIds: [ctx.project.id],
                    externalId: 'platform-delete-test',
                }, ctx.user.id),
                scope: AppConnectionScope.PLATFORM,
            }
            await db.save('app_connection', platformConnection)

            const response = await ctx.delete(`/v1/app-connections/${platformConnection.id}`)

            expect(response?.statusCode).toBe(StatusCodes.FORBIDDEN)

            const stillExists = await db.findOneBy('app_connection', { id: platformConnection.id })
            expect(stillExists).not.toBeNull()
        })
    })
})
