import { ActivepiecesError, ErrorCode, isNil, PlatformId, ProjectId, tryCatch } from '@activepieces/core-utils'
import { PieceMetadata, PieceMetadataModel } from '@activepieces/pieces-framework'
import { apVersionUtil, safeHttp } from '@activepieces/server-utils'
import { AddPieceRequestBody, EngineResponse, EngineResponseStatus, EXACT_VERSION_REGEX, ExecuteExtractPieceMetadata, FileCompression, FileId, FileType, PackageType, PiecePackage, PieceType, WorkerJobType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { fileService } from '../file/file.service'
import { rejectedPromiseHandler } from '../helper/promise-handler'
import { isToolSearchEnabled } from '../tool-search/tool-search-flag'
import { toolSearchReindexJob } from '../tool-search/tool-search-reindex.job'
import { userInteractionWatcher } from '../workers/user-interaction-watcher'
import { pieceMetadataService } from './metadata/piece-metadata-service'
import { isSupportedRelease } from './metadata/utils'

export const pieceInstallService = (log: FastifyBaseLogger) => ({
    async installPiece(
        platformId: string,
        params: AddPieceRequestBody,
    ): Promise<PieceMetadataModel> {
        try {
            const piecePackage = await savePiecePackage(platformId, params, log)
            const pieceInformation = await extractPieceInformation({
                ...piecePackage,
                platformId,
            }, log)
            assertSupportsCurrentRelease(pieceInformation)
            const archiveId = piecePackage.packageType === PackageType.ARCHIVE ? piecePackage.archiveId : undefined
            const { piece: savedPiece } = await pieceMetadataService(log).create({
                pieceMetadata: {
                    ...pieceInformation,
                    minimumSupportedRelease:
                        pieceInformation.minimumSupportedRelease ?? '0.0.0',
                    maximumSupportedRelease:
                        pieceInformation.maximumSupportedRelease ?? '999.999.999',
                    name: pieceInformation.name,
                    version: pieceInformation.version,
                    i18n: pieceInformation.i18n,
                },
                packageType: params.packageType,
                platformId,
                pieceType: PieceType.CUSTOM,
                archiveId,
            })
            // Reconcile tool-search for this tenant only (async, never blocking the install) so the new
            // custom piece's actions/triggers become searchable. Scoped → the shared catalog is untouched.
            // Gated on the flag so an install never enqueues a reconcile while tool-search is disabled.
            if (isToolSearchEnabled()) {
                rejectedPromiseHandler(toolSearchReindexJob(log).enqueue({ type: 'platform', platformId }), log)
            }
            return savedPiece
        }
        catch (error) {
            log.error({ error }, '[pieceInstallService#add] Failed to add piece')

            if (error instanceof ActivepiecesError && error.error.code === ErrorCode.VALIDATION) {
                throw error
            }
            throw new ActivepiecesError({
                code: ErrorCode.ENGINE_OPERATION_FAILURE,
                params: {
                    message: error instanceof Error ? error.message : String(error),
                },
            })
        }
    },
})


async function savePiecePackage(platformId: string | undefined, params: AddPieceRequestBody, log: FastifyBaseLogger): Promise<PiecePackage> {

    switch (params.packageType) {
        case PackageType.ARCHIVE: {
            const archiveId = await saveArchive({
                projectId: undefined,
                platformId,
                archive: params.pieceArchive.data as Buffer,
            }, log)
            return {
                ...params,
                pieceType: PieceType.CUSTOM,
                archiveId,
                platformId: platformId!,
                packageType: params.packageType,
            }
        }

        case PackageType.REGISTRY: {
            const pieceVersion = params.pieceVersion ?? await resolveLatestNpmVersion(params.pieceName)
            return {
                ...params,
                pieceVersion,
                pieceType: PieceType.CUSTOM,
                platformId: platformId!,
            }
        }
    }
}

async function resolveLatestNpmVersion(pieceName: string): Promise<string> {
    const { data: response, error } = await tryCatch(() =>
        safeHttp.axios.get<{ version?: unknown }>(`${NPM_REGISTRY_URL}/${pieceName}/latest`, { validateStatus: (status) => status < 500 }),
    )
    const version = response?.data?.version
    if (error !== null || response.status !== 200 || typeof version !== 'string' || !EXACT_VERSION_REGEX.test(version)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Could not find the latest version of ${pieceName} on npm. Enter an exact version.` },
        })
    }
    return version
}

function assertSupportsCurrentRelease(piece: PieceMetadata): void {
    const currentRelease = apVersionUtil.getCurrentRelease()
    if (isSupportedRelease(currentRelease, piece)) {
        return
    }
    throw new ActivepiecesError({
        code: ErrorCode.VALIDATION,
        params: { message: `${piece.name}@${piece.version} does not support Activepieces ${currentRelease}. Enter a version that supports it.` },
    })
}

const NPM_REGISTRY_URL = 'https://registry.npmjs.org'

const extractPieceInformation = async (request: ExecuteExtractPieceMetadata, log: FastifyBaseLogger): Promise<PieceMetadata> => {
    const engineResponse = await userInteractionWatcher.submitAndWaitForResponse<EngineResponse<PieceMetadata>>({
        jobType: WorkerJobType.EXECUTE_EXTRACT_PIECE_INFORMATION,
        platformId: request.platformId,
        piece: request,
        projectId: undefined,
    }, log)

    if (engineResponse.status !== EngineResponseStatus.OK) {
        throw new Error(engineResponse.error)
    }
    return engineResponse.response
}

const saveArchive = async (
    params: GetPieceArchivePackageParams,
    log: FastifyBaseLogger,
): Promise<FileId> => {
    const { projectId, platformId, archive } = params

    const archiveFile = await fileService(log).save({
        projectId: isNil(platformId) ? projectId : undefined,
        platformId,
        data: archive,
        size: archive.length,
        type: FileType.PACKAGE_ARCHIVE,
        compression: FileCompression.NONE,
    })

    return archiveFile.id
}

type GetPieceArchivePackageParams = {
    archive: Buffer
    projectId?: ProjectId
    platformId?: PlatformId
}

