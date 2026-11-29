import {
    apId,
    ErrorCode,
    PackageType,
    PieceType,
} from '@activepieces/shared'
import { FastifyBaseLogger, FastifyInstance } from 'fastify'
import { Repository } from 'typeorm'
import { databaseConnection } from '../../../../src/app/database/database-connection'
import { pieceMetadataService } from '../../../../src/app/pieces/metadata/piece-metadata-service'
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

beforeEach(async () => {
    await databaseConnection().getRepository('piece_metadata').createQueryBuilder().delete().execute()
})

describe('Piece Metadata Create', () => {
    it('should insert a piece via create', async () => {
        const service = pieceMetadataService(mockLog)

        await service.create({
            pieceMetadata: {
                name: 'piece-a',
                displayName: 'Piece A',
                version: '1.0.0',
                minimumSupportedRelease: '0.0.0',
                maximumSupportedRelease: '9.9.9',
                actions: {},
                triggers: {},
                authors: [],
                logoUrl: 'https://example.com/logo.png',
            },
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            publishCacheRefresh: false,
        })

        const repo = databaseConnection().getRepository('piece_metadata')
        const allPieces = await repo.find()
        expect(allPieces).toHaveLength(1)
        expect(allPieces[0].name).toBe('piece-a')
    })

    it('should reject duplicate piece creation', async () => {
        const service = pieceMetadataService(mockLog)

        await service.create({
            pieceMetadata: {
                name: 'piece-dup',
                displayName: 'Piece Dup',
                version: '1.0.0',
                minimumSupportedRelease: '0.0.0',
                maximumSupportedRelease: '9.9.9',
                actions: {},
                triggers: {},
                authors: [],
                logoUrl: 'https://example.com/logo.png',
            },
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            publishCacheRefresh: false,
        })

        await expect(service.create({
            pieceMetadata: {
                name: 'piece-dup',
                displayName: 'Piece Dup',
                version: '1.0.0',
                minimumSupportedRelease: '0.0.0',
                maximumSupportedRelease: '9.9.9',
                actions: {},
                triggers: {},
                authors: [],
                logoUrl: 'https://example.com/logo.png',
            },
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            publishCacheRefresh: false,
        })).rejects.toThrow()
    })

    it('should reject with a validation error and keep one row when another sync inserts the same official piece after the existence check', async () => {
        const service = pieceMetadataService(mockLog)
        const cloudRowId = apId()
        const cloudPieceParams = {
            pieceMetadata: {
                id: cloudRowId,
                name: 'piece-race',
                displayName: 'Piece Race',
                version: '1.0.0',
                minimumSupportedRelease: '0.0.0',
                maximumSupportedRelease: '9.9.9',
                actions: {},
                triggers: {},
                authors: [],
                logoUrl: 'https://example.com/logo.png',
            },
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            publishCacheRefresh: false,
        }
        await service.create(cloudPieceParams)

        const staleExistenceCheck = vi.spyOn(Repository.prototype, 'find').mockResolvedValueOnce([])
        try {
            await expect(service.create(cloudPieceParams)).rejects.toMatchObject({
                error: {
                    code: ErrorCode.VALIDATION,
                    params: { message: 'piece_metadata_already_exists name=piece-race version=1.0.0' },
                },
            })
            expect(staleExistenceCheck).toHaveBeenCalled()
        }
        finally {
            staleExistenceCheck.mockRestore()
        }

        const rows = await databaseConnection().getRepository('piece_metadata').findBy({ name: 'piece-race', version: '1.0.0' })
        expect(rows).toHaveLength(1)
        expect(rows[0].id).toBe(cloudRowId)
    })

    it('should bulk delete pieces', async () => {
        const service = pieceMetadataService(mockLog)

        await service.create({
            pieceMetadata: {
                name: 'delete-me',
                displayName: 'Delete Me',
                version: '1.0.0',
                minimumSupportedRelease: '0.0.0',
                maximumSupportedRelease: '9.9.9',
                actions: {},
                triggers: {},
                authors: [],
                logoUrl: 'https://example.com/logo.png',
            },
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            publishCacheRefresh: false,
        })

        await service.create({
            pieceMetadata: {
                name: 'keep-me',
                displayName: 'Keep Me',
                version: '1.0.0',
                minimumSupportedRelease: '0.0.0',
                maximumSupportedRelease: '9.9.9',
                actions: {},
                triggers: {},
                authors: [],
                logoUrl: 'https://example.com/logo.png',
            },
            packageType: PackageType.REGISTRY,
            pieceType: PieceType.OFFICIAL,
            publishCacheRefresh: false,
        })

        await service.bulkDelete([{ name: 'delete-me', version: '1.0.0' }])

        const repo = databaseConnection().getRepository('piece_metadata')
        const allPieces = await repo.find()
        expect(allPieces).toHaveLength(1)
        expect(allPieces[0].name).toBe('keep-me')
    })
})
