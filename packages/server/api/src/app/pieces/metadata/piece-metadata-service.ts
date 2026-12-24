import { ActivepiecesError, apId, assertNotNullOrUndefined, chunk, ErrorCode, isNil, LocalesEnum, PlatformId } from '@activepieces/core-utils'
import { PieceMetadata, PieceMetadataModel, PieceMetadataModelSummary, PiecePackageInformation, pieceTranslation } from '@activepieces/pieces-framework'
import { apVersionUtil } from '@activepieces/server-utils'
import { ActionExistence, EXACT_VERSION_REGEX, FlowActionType, flowPieceUtil, flowStructureUtil, FlowTriggerType, FlowVersion, GetPieceUsageResponse, PackageType, PieceAudienceFilter, PieceCategory, PieceOrderBy, PiecePackage, PieceSortBy, PieceType, PieceUsageFlow, PrivatePiecePackage, PublicPiecePackage, SuggestionType } from '@activepieces/shared'
import dayjs from 'dayjs'
import { FastifyBaseLogger } from 'fastify'
import semVer from 'semver'
import { EntityManager, FindOptionsSelect, In, IsNull, Not } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { distributedStore } from '../../database/redis-connections'
import { resolveVisibility, VisibilityPolicy } from '../../ee/pieces/filters/piece-filtering-utils'
import { flowVersionRepo } from '../../flows/flow-version/flow-version.service'
import { projectRepo, projectService } from '../../project/project-service'
import { pieceCache, PieceRegistryEntry } from './piece-cache'
import { PieceMetadataEntity, PieceMetadataSchema } from './piece-metadata-entity'
import { pieceTranslationService } from './piece-translation-service'
import { filterActionsByAudience, filterPieceBasedOnType, isNewerVersion, isSupportedRelease, lastVersionOfEachPiece, loadDevPiecesIfEnabled, pieceListUtils } from './utils'

export const pieceRepos = repoFactory(PieceMetadataEntity)

const NEW_OFFICIAL_PIECE_TTL_SECONDS = 60 * 60
const FLOW_VERSION_CHUNK_SIZE = 50

export const pieceMetadataService = (log: FastifyBaseLogger) => {
    return {
        async setup(): Promise<void> {
            await pieceCache(log).setup()
        },
        async list(params: ListParams): Promise<PieceMetadataModelSummary[]> {
            const locale = params.locale ?? LocalesEnum.ENGLISH
            const { pieces: translatedPieces, untranslatedNames } = await dedupe(`list:${params.platformId ?? ''}:${locale}`, () => fetchLatestPieces({
                platformId: params.platformId,
                locale,
                log,
            }))
            const policy = await resolveVisibility({ platformId: params.platformId, projectId: params.projectId, log })
            const audience = params.audience ?? PieceAudienceFilter.HUMAN
            const audiencePieces = translatedPieces.map((piece) => ({ ...piece, actions: filterActionsByAudience(piece.actions, audience) }))
            const sortedPieces = await pieceListUtils(log).sortAndSearchPieces({
                ...params,
                pieces: audiencePieces,
                untranslatedNames,
                suggestionType: params.suggestionType,
            })
            const visiblePieces = params.includeHidden ? sortedPieces : sortedPieces.filter((piece) => !piece.deprecated)
            const filteredPieces = params.includeHidden || isNil(policy) ? visiblePieces : policy.filterPieces(visiblePieces)

            const summaries = toPieceMetadataModelSummary({ pieces: filteredPieces, originalPieces: audiencePieces, suggestionType: params.suggestionType })
            return params.includeHidden || isNil(policy) ? summaries : policy.filterComponents(summaries)
        },
        async registry(params: RegistryParams): Promise<PiecePackageInformation[]> {
            const registry = filterRegistry(await loadRegistry(log), {
                release: params.release,
                platformId: params.platformId,
            })
            return registry.map((piece) => ({
                name: piece.name,
                version: piece.version,
            }))
        },
        async getVisibility({ projectId, platformId }: GetVisibilityParams): Promise<VisibilityPolicy | null> {
            return resolveVisibility({ platformId, projectId, log })
        },
        async get({ projectId, platformId, version, name, locale, visibility }: GetOrThrowParams): Promise<PieceMetadataModel | undefined> {
            const bestMatch = await findExactVersion(log, { name, version, platformId })
            if (isNil(bestMatch)) {
                return undefined
            }
            const piece = await dedupe(`piece:${bestMatch.name}:${bestMatch.version}:${bestMatch.platformId ?? ''}`, () => fetchPieceVersion({
                pieceName: bestMatch.name,
                version: bestMatch.version,
                platformId: bestMatch.platformId,
                log,
            }))

            if (isNil(piece)) {
                return undefined
            }
            const resolvedPiece = await resolveTranslations({ piece, locale: locale ?? LocalesEnum.ENGLISH })

            const policy = visibility === undefined ? await resolveVisibility({ platformId, projectId, log }) : visibility
            if (isNil(policy)) {
                return resolvedPiece
            }
            if (!policy.isPieceVisible(resolvedPiece.name)) {
                return undefined
            }
            return policy.filterPieceComponents(resolvedPiece)
        },
        async checkActionsExist({ actions, platformId }: CheckActionsExistParams): Promise<ActionExistence> {
            const latestVersions = await Promise.all(Object.keys(actions).map((name) => findExactVersion(log, { name, version: undefined, platformId })))
            const lookups = latestVersions.flatMap((latest) => isNil(latest) ? [] : actions[latest.name].map((actionName) => ({ ...latest, actionName })))
            if (lookups.length === 0) {
                return {}
            }
            const rows: { pieceName: string, actionName: string, exists: boolean }[] = await pieceRepos().query(
                `
                SELECT lookup.piece_name AS "pieceName",
                       lookup.action_name AS "actionName",
                       (pm."actions" -> lookup.action_name) IS NOT NULL
                       AND (pm."actions" -> lookup.action_name ->> 'audience') IS DISTINCT FROM 'ai' AS "exists"
                FROM unnest($1::varchar[], $2::varchar[], $3::varchar[], $4::varchar[]) AS lookup(piece_name, version, platform_id, action_name)
                LEFT JOIN "piece_metadata" AS pm
                  ON pm."name" = lookup.piece_name
                 AND pm."version" = lookup.version
                 AND pm."platformId" IS NOT DISTINCT FROM lookup.platform_id
                `,
                [
                    lookups.map((lookup) => lookup.name),
                    lookups.map((lookup) => lookup.version),
                    lookups.map((lookup) => lookup.platformId ?? null),
                    lookups.map((lookup) => lookup.actionName),
                ],
            )
            return rows.reduce<ActionExistence>((acc, row) => ({ ...acc, [row.pieceName]: { ...acc[row.pieceName], [row.actionName]: row.exists } }), {})
        },
        async getOrThrow({ version, name, platformId, locale }: GetOrThrowParams): Promise<PieceMetadataModel> {
            const piece = await this.get({ version, name, platformId, locale })
            if (isNil(piece)) {
                throw new ActivepiecesError({
                    code: ErrorCode.ENTITY_NOT_FOUND,
                    params: {
                        message: `piece_metadata_not_found pieceName=${name}`,
                    },
                })
            }
            return piece
        },
        async updateUsage({ id, usage }: UpdateUsage): Promise<void> {
            const existingMetadata = await pieceRepos().findOneByOrFail({
                id,
            })
            await pieceRepos().update(id, {
                projectUsage: usage,
                updated: existingMetadata.updated,
                created: existingMetadata.created,
            })
        },
        async resolveExactVersion({ name, version, platformId }: GetExactPieceVersionParams): Promise<string> {
            const isExactVersion = EXACT_VERSION_REGEX.test(version)

            if (isExactVersion) {
                return version
            }

            const pieceMetadata = await this.getOrThrow({
                name,
                version,
                platformId,
            })

            return pieceMetadata.version
        },
        async create({
            pieceMetadata,
            platformId,
            packageType,
            pieceType,
            archiveId,
            publishCacheRefresh = true,
        }: CreateParams): Promise<CreatedPieceVersion> {
            const { piece, previousVersion: previousVersionSeenBeforeInsert } = await insertPieceVersion({ pieceMetadata, platformId, packageType, pieceType, archiveId })
            const noOfficialVersionBeforeInsert = isNil(previousVersionSeenBeforeInsert) && isNil(platformId)
            const previousVersion = noOfficialVersionBeforeInsert && !(await isFirstToAnnounceNewPiece({ piece }))
                ? await findPreviousOfficialVersion({ piece })
                : previousVersionSeenBeforeInsert
            log.info({ piece: { name: pieceMetadata.name, version: pieceMetadata.version, previousVersion, type: pieceType }, platform: { id: platformId } }, '[pieceMetadataService#create] Piece version installed')
            if (publishCacheRefresh) {
                await pieceCache(log).invalidate()
            }
            return { piece, previousVersion }
        },

        async bulkDelete(pieces: { name: string, version: string }[]): Promise<void> {
            await Promise.all(pieces.map((piece) =>
                pieceRepos().delete({ name: piece.name, version: piece.version }),
            ))
            await pieceCache(log).invalidate()
        },

        getDeletableOrThrow: async ({ id, platformId }: DeleteParams) => getDeletableOrThrow({ id, platformId, log }),

        flowsUsing: async ({ pieceName, platformId }: Omit<FindFlowsUsingPieceParams, 'log'>) => findFlowsUsingPiece({ pieceName, platformId, log }),

        async delete({ id, platformId }: DeleteParams): Promise<void> {
            const piece = await getDeletableOrThrow({ id, platformId, log })
            await pieceRepos().delete({ name: piece.name, platformId, pieceType: PieceType.CUSTOM })
            await pieceCache(log).invalidate()
        },

        async getUsage({ pieceName, platformId }: { pieceName: string, platformId: PlatformId }): Promise<GetPieceUsageResponse> {
            const flows = await findFlowsUsingPiece({ pieceName, platformId, log })
            return { flows }
        },
    }
}

async function getDeletableOrThrow({ id, platformId, log }: DeleteParams & { log: FastifyBaseLogger }) {
    const piece = await pieceRepos().findOneBy({ id })
    if (isNil(piece) || piece.platformId !== platformId) {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { entityType: 'piece', entityId: id },
        })
    }
    if (piece.pieceType !== PieceType.CUSTOM) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Only custom pieces can be deleted' },
        })
    }
    const flowsUsingPiece = await findFlowsUsingPiece({ pieceName: piece.name, platformId, log })
    if (flowsUsingPiece.length > 0) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: buildPieceInUseMessage(flowsUsingPiece.map((flow) => flow.displayName)) },
        })
    }
    return piece
}

async function findFlowsUsingPiece({ pieceName, platformId, log }: FindFlowsUsingPieceParams): Promise<PieceUsageFlow[]> {
    const projectIds = await projectService(log).getProjectIdsByPlatform(platformId)
    if (projectIds.length === 0) {
        return []
    }
    const latestVersionSubquery = flowVersionRepo()
        .createQueryBuilder('fv_latest')
        .select('fv_latest.id')
        .where('fv_latest."flowId" = flow.id')
        .orderBy('fv_latest.created', 'DESC')
        .limit(1)

    const candidates = await flowVersionRepo().createQueryBuilder('flow_version')
        .innerJoin('flow_version.flow', 'flow')
        .select('flow_version.id', 'id')
        .addSelect('flow_version."flowId"', 'flowId')
        .addSelect('flow_version."displayName"', 'displayName')
        .addSelect('flow."projectId"', 'projectId')
        .addSelect('flow."publishedVersionId"', 'publishedVersionId')
        .where('flow."projectId" IN (:...projectIds)', { projectIds })
        .andWhere('flow_version.trigger::text LIKE :needle', { needle: `%"${escapeLikePattern(pieceName)}"%` })
        .andWhere(`(flow_version.id = flow."publishedVersionId" OR flow_version.id = (${latestVersionSubquery.getQuery()}))`)
        .getRawMany<FlowVersionUsageCandidate>()
    const componentNamesByVersionId = await findPieceComponentNamesByVersionId({
        versionIds: candidates.map((candidate) => candidate.id),
        pieceName,
    })

    const flowsById = new Map<string, { displayName: string, projectId: string, published: boolean, actionNames: string[] }>()
    for (const candidate of candidates) {
        const actionNames = componentNamesByVersionId.get(candidate.id)
        if (isNil(actionNames)) {
            continue
        }
        const isPublishedVersion = candidate.id === candidate.publishedVersionId
        const existing = flowsById.get(candidate.flowId)
        if (!isNil(existing) && (existing.published || !isPublishedVersion)) {
            continue
        }
        flowsById.set(candidate.flowId, {
            displayName: candidate.displayName,
            projectId: candidate.projectId,
            published: isPublishedVersion,
            actionNames,
        })
    }
    if (flowsById.size === 0) {
        return []
    }
    const usedProjectIds = [...new Set([...flowsById.values()].map((flow) => flow.projectId))]
    const projects = await projectRepo().find({
        where: { id: In(usedProjectIds), platformId },
        select: ['id', 'displayName'],
    })
    const projectNamesById = new Map(projects.map((project) => [project.id, project.displayName]))
    return [...flowsById.entries()].map(([id, flow]) => ({
        id,
        displayName: flow.displayName,
        projectId: flow.projectId,
        projectName: projectNamesById.get(flow.projectId) ?? '',
        published: flow.published,
        actionNames: flow.actionNames,
    }))
}

async function findPieceComponentNamesByVersionId({ versionIds, pieceName }: { versionIds: string[], pieceName: string }): Promise<Map<string, string[]>> {
    const componentNamesByVersionId = new Map<string, string[]>()
    for (const versionIdsChunk of chunk(versionIds, FLOW_VERSION_CHUNK_SIZE)) {
        const flowVersions = await flowVersionRepo().find({
            where: { id: In(versionIdsChunk) },
            select: { id: true, trigger: true },
        })
        for (const flowVersion of flowVersions) {
            if (flowPieceUtil.getUsedPieces(flowVersion.trigger).includes(pieceName)) {
                componentNamesByVersionId.set(flowVersion.id, getPieceComponentNamesInFlowVersion({ flowVersion, pieceName }))
            }
        }
    }
    return componentNamesByVersionId
}

function escapeLikePattern(value: string): string {
    return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

function getPieceComponentNamesInFlowVersion({ flowVersion, pieceName }: { flowVersion: Pick<FlowVersion, 'trigger'>, pieceName: string }): string[] {
    const names = flowStructureUtil.getAllSteps(flowVersion.trigger).flatMap((step) => {
        if (step.type === FlowActionType.PIECE && step.settings.pieceName === pieceName && !isNil(step.settings.actionName)) {
            return [step.settings.actionName]
        }
        if (step.type === FlowTriggerType.PIECE && step.settings.pieceName === pieceName && !isNil(step.settings.triggerName)) {
            return [step.settings.triggerName]
        }
        return []
    })
    return [...new Set(names)]
}

function pieceAlreadyExistsError({ name, version }: PieceAlreadyExistsErrorParams): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.VALIDATION,
        params: {
            message: `piece_metadata_already_exists name=${name} version=${version}`,
        },
    })
}

function buildPieceInUseMessage(flowNames: string[]): string {
    const previewLimit = 3
    const preview = flowNames.slice(0, previewLimit).map((name) => `"${name}"`).join(', ')
    const remaining = flowNames.length - previewLimit
    const flowList = remaining > 0 ? `${preview} and ${remaining} more` : preview
    if (flowNames.length === 1) {
        return `Cannot delete this piece because it is still used by the flow ${flowList}. Remove the piece from that flow first.`
    }
    return `Cannot delete this piece because it is still used by ${flowNames.length} flows: ${flowList}. Remove the piece from those flows first.`
}

export const getPiecePackageWithoutArchive = async (
    log: FastifyBaseLogger,
    platformId: PlatformId | undefined,
    pkg: Omit<PublicPiecePackage, 'directoryPath' | 'pieceType' | 'packageType'> | Omit<PrivatePiecePackage, 'archiveId' | 'archive' | 'pieceType' | 'packageType'>,
): Promise<PiecePackage> => {
    const pieceMetadata = await pieceMetadataService(log).getOrThrow({
        name: pkg.pieceName,
        version: pkg.pieceVersion,
        platformId,
    })
    switch (pieceMetadata.packageType) {
        case PackageType.ARCHIVE:
            assertNotNullOrUndefined(pieceMetadata.platformId, 'platformId is required')
            return {
                pieceName: pieceMetadata.name,
                pieceVersion: pieceMetadata.version,
                pieceType: pieceMetadata.pieceType,
                packageType: pieceMetadata.packageType,
                archiveId: pieceMetadata.archiveId!,
                platformId: pieceMetadata.platformId,
            }
        case PackageType.REGISTRY: {
            const piecePlatformId = pieceMetadata.platformId
            if (pieceMetadata.pieceType === PieceType.CUSTOM) {
                assertNotNullOrUndefined(piecePlatformId, 'platformId is required')
                return {
                    pieceName: pieceMetadata.name,
                    pieceVersion: pieceMetadata.version,
                    packageType: pieceMetadata.packageType,
                    pieceType: pieceMetadata.pieceType,
                    platformId: piecePlatformId,
                }
            }
            return {
                pieceName: pieceMetadata.name,
                pieceVersion: pieceMetadata.version,
                packageType: pieceMetadata.packageType,
                pieceType: pieceMetadata.pieceType,
            }
        }
        default: {
            throw new Error(`Unhandled packageType: ${(pieceMetadata as { packageType: string }).packageType}`)
        }
    }
}

export function toPieceMetadataModelSummary<T extends PieceMetadataSchema | PieceMetadataModel>({ pieces, originalPieces, suggestionType }: ToPieceMetadataModelSummaryParams<T>): PieceMetadataModelSummary[] {
    const originalPieceByName = new Map(originalPieces.map((piece) => [piece.name, piece]))
    return pieces.map((piece) => {
        const originalPiece = originalPieceByName.get(piece.name)
        assertNotNullOrUndefined(originalPiece, `Original metadata not found for ${piece.name}`)
        return {
            ...piece,
            actions: Object.keys(originalPiece.actions).length,
            triggers: Object.keys(originalPiece.triggers).length,
            suggestedActions: suggestionType === SuggestionType.ACTION || suggestionType === SuggestionType.ACTION_AND_TRIGGER ?
                Object.values(piece.actions) : undefined,
            suggestedTriggers: suggestionType === SuggestionType.TRIGGER || suggestionType === SuggestionType.ACTION_AND_TRIGGER ?
                Object.values(piece.triggers) : undefined,
        }
    })
}

async function isFirstToAnnounceNewPiece({ piece }: PieceParams): Promise<boolean> {
    return distributedStore.putIfAbsent(`official-piece-added:${piece.name}`, true, NEW_OFFICIAL_PIECE_TTL_SECONDS)
}

async function findPreviousOfficialVersion({ piece }: PieceParams): Promise<string | null> {
    const otherVersions = await pieceRepos().find({
        select: { version: true },
        where: { name: piece.name, platformId: IsNull(), version: Not(piece.version) },
    })
    return previousVersionOf({ versions: otherVersions, version: piece.version })
}

function previousVersionOf({ versions, version }: PreviousVersionOfParams): string | null {
    const olderVersions = versions.filter((existing) => isNewerVersion(version, existing.version))
    return newestVersion(olderVersions.length > 0 ? olderVersions : versions)
}

function newestVersion(versions: Pick<PieceMetadataSchema, 'version'>[]): string | null {
    return versions.reduce<string | null>((newest, { version }) => isNil(newest) || isNewerVersion(version, newest) ? version : newest, null)
}

async function insertPieceVersion({ pieceMetadata, platformId, packageType, pieceType, archiveId }: InsertPieceVersionParams): Promise<CreatedPieceVersion> {
    const existingVersions = await pieceRepos().find({
        select: { version: true, created: true },
        where: { name: pieceMetadata.name, platformId: platformId ?? IsNull() },
    })
    if (existingVersions.some((existing) => existing.version === pieceMetadata.version)) {
        throw pieceAlreadyExistsError({ name: pieceMetadata.name, version: pieceMetadata.version })
    }
    const previousVersion = previousVersionOf({ versions: existingVersions, version: pieceMetadata.version })
    const oldestCreated = existingVersions.reduce<string | null>((oldest, existing) => isNil(oldest) || existing.created < oldest ? existing.created : oldest, null)
    const pieceRow: Omit<PieceMetadataSchema, 'updated'> = {
        id: pieceType === PieceType.OFFICIAL ? pieceMetadata.id ?? apId() : apId(),
        created: oldestCreated ?? dayjs().toISOString(),
        projectUsage: pieceType === PieceType.OFFICIAL ? pieceMetadata.projectUsage ?? 0 : 0,
        name: pieceMetadata.name,
        displayName: pieceMetadata.displayName,
        logoUrl: pieceMetadata.logoUrl,
        description: pieceMetadata.description,
        version: pieceMetadata.version,
        authors: pieceMetadata.authors,
        auth: pieceMetadata.auth,
        actions: pieceMetadata.actions,
        triggers: pieceMetadata.triggers,
        categories: pieceMetadata.categories,
        deprecated: pieceMetadata.deprecated,
        minimumSupportedRelease: pieceMetadata.minimumSupportedRelease,
        maximumSupportedRelease: pieceMetadata.maximumSupportedRelease,
        contextInfo: pieceMetadata.contextInfo,
        i18n: pieceMetadata.i18n,
        packageType,
        pieceType,
        archiveId,
        platformId,
    }
    const piece = await transaction(async (entityManager) => {
        const { raw: insertedRows } = await pieceRepos(entityManager).createQueryBuilder().insert().into('piece_metadata').values(pieceRow).orIgnore().returning('id').execute()
        if (!Array.isArray(insertedRows) || insertedRows.length === 0) {
            throw pieceAlreadyExistsError({ name: pieceMetadata.name, version: pieceMetadata.version })
        }
        await pieceTranslationService.save({ pieceMetadataId: pieceRow.id, i18n: pieceMetadata.i18n, entityManager })
        return pieceRepos(entityManager).findOneByOrFail({ id: pieceRow.id })
    })
    return { piece, previousVersion }
}

const sortByVersionDescending = <T extends { version: string }>(a: T, b: T): number => {
    const aValid = semVer.valid(a.version)
    const bValid = semVer.valid(b.version)
    if (!aValid && !bValid) {
        return b.version.localeCompare(a.version)
    }
    if (!aValid) {
        return 1
    }
    if (!bValid) {
        return -1
    }
    return semVer.rcompare(a.version, b.version)
}

const findExactVersion = async (
    log: FastifyBaseLogger,
    params: { name: string, version: string | undefined, platformId: string | undefined },
): Promise<{ name: string, version: string, platformId: string | undefined } | undefined> => {
    const { name, version, platformId } = params
    const versionToSearch = findNextExcludedVersion(version)
    const currentRelease = apVersionUtil.getCurrentRelease()
    const registry = filterRegistry(await loadRegistry(log), { release: currentRelease, platformId })
    const matchingRegistryEntries = registry.filter((entry) => {
        if (entry.name !== name) {
            return false
        }
        if (isNil(versionToSearch)) {
            return true
        }
        return semVer.compare(entry.version, versionToSearch.nextExcludedVersion) < 0
            && semVer.compare(entry.version, versionToSearch.baseVersion) >= 0
    })

    if (matchingRegistryEntries.length === 0) {
        return undefined
    }

    const sortedEntries = matchingRegistryEntries.sort(sortByVersionDescending)
    return {
        name: sortedEntries[0].name,
        version: sortedEntries[0].version,
        platformId: sortedEntries[0].platformId,
    }
}

const findNextExcludedVersion = (version: string | undefined): { baseVersion: string, nextExcludedVersion: string } | undefined => {
    if (version?.startsWith('^')) {
        const baseVersion = version.substring(1)
        return {
            baseVersion,
            nextExcludedVersion: increaseMajorVersion(baseVersion),
        }
    }
    if (version?.startsWith('~')) {
        const baseVersion = version.substring(1)
        return {
            baseVersion,
            nextExcludedVersion: increaseMinorVersion(baseVersion),
        }
    }
    if (isNil(version)) {
        return undefined
    }
    return {
        baseVersion: version,
        nextExcludedVersion: increasePatchVersion(version),
    }
}

const increasePatchVersion = (version: string): string => {
    const incrementedVersion = semVer.inc(version, 'patch')
    if (isNil(incrementedVersion)) {
        throw new Error(`Failed to increase patch version ${version}`)
    }
    return incrementedVersion
}

const increaseMinorVersion = (version: string): string => {
    const incrementedVersion = semVer.inc(version, 'minor')
    if (isNil(incrementedVersion)) {
        throw new Error(`Failed to increase minor version ${version}`)
    }
    return incrementedVersion
}

const increaseMajorVersion = (version: string): string => {
    const incrementedVersion = semVer.inc(version, 'major')
    if (isNil(incrementedVersion)) {
        throw new Error(`Failed to increase major version ${version}`)
    }
    return incrementedVersion
}

async function fetchLatestPieces({ platformId, locale = LocalesEnum.ENGLISH, log }: FetchLatestPiecesParams): Promise<LatestPieces> {
    const currentRelease = apVersionUtil.getCurrentRelease()

    const latestPieces = await dedupe(`latest-pieces:${currentRelease}`, () => fetchLatestCompatiblePiecesFromDB(currentRelease))
    const devPieces = await loadDevPiecesIfEnabled(log)

    const devPieceNames = new Set(devPieces.map((p) => p.name))
    const merged = [...latestPieces.filter((p) => !devPieceNames.has(p.name)), ...devPieces]
        .filter((piece) => filterPieceBasedOnType(platformId, piece))
        .filter((piece) => isSupportedRelease(currentRelease, piece))
    const newestVersions = lastVersionOfEachPiece(merged)
    const translatedPieces = await translatePieces({ pieces: newestVersions, locale })
    return { pieces: translatedPieces, untranslatedNames: untranslatedNamesOf({ originalPieces: newestVersions, translatedPieces }) }
}

function untranslatedNamesOf({ originalPieces, translatedPieces }: UntranslatedNamesOfParams): Map<string, string> {
    return new Map(originalPieces
        .filter((piece, index) => piece.displayName !== translatedPieces[index].displayName)
        .map((piece) => [piece.name, piece.displayName]))
}

async function fetchPieceVersion({ pieceName, version, platformId, log }: FetchPieceVersionParams): Promise<PieceMetadataSchema | null> {
    const devPieces = await loadDevPiecesIfEnabled(log)
    const devPiece = devPieces.find((p) => p.name === pieceName && p.version === version)
    if (!isNil(devPiece)) {
        return devPiece
    }

    const foundPiece = await pieceRepos().findOne({
        where: {
            name: pieceName,
            version,
            platformId: platformId ?? IsNull(),
        },
        select: PIECE_COLUMNS_WITHOUT_TRANSLATIONS,
    })
    return foundPiece ?? null
}

export async function fetchLatestCompatiblePiecesFromDB(currentRelease: string): Promise<PieceMetadataSchema[]> {
    const allKeys = await pieceRepos()
        .createQueryBuilder('pm')
        .select(['pm."id"', 'pm."name"', 'pm."version"', 'pm."platformId"', 'pm."minimumSupportedRelease"', 'pm."maximumSupportedRelease"'])
        .getRawMany<PieceKey>()

    const compatibleKeys = allKeys.filter((piece) => isSupportedRelease(currentRelease, piece))
    const latestIds = pickLatestVersionIds(compatibleKeys)
    if (latestIds.length === 0) {
        return []
    }
    return pieceRepos().find({ where: { id: In(latestIds) }, select: PIECE_COLUMNS_WITHOUT_TRANSLATIONS })
}

const PIECE_COLUMNS_WITHOUT_TRANSLATIONS: FindOptionsSelect<PieceMetadataSchema> = {
    id: true,
    created: true,
    updated: true,
    name: true,
    authors: true,
    displayName: true,
    logoUrl: true,
    projectUsage: true,
    description: true,
    platformId: true,
    version: true,
    minimumSupportedRelease: true,
    maximumSupportedRelease: true,
    auth: true,
    actions: true,
    triggers: true,
    pieceType: true,
    categories: true,
    deprecated: true,
    packageType: true,
    archiveId: true,
}

function pickLatestVersionIds(pieces: PieceKey[]): string[] {
    const latest = new Map<string, PieceKey>()
    for (const piece of pieces) {
        const key = `${piece.name}:${piece.platformId ?? ''}`
        const existing = latest.get(key)
        if (isNil(existing) || isNewerVersion(piece.version, existing.version)) {
            latest.set(key, piece)
        }
    }
    return Array.from(latest.values()).map((p) => p.id)
}

async function resolveTranslations({ piece, locale }: ResolveTranslationsParams): Promise<PieceMetadataSchema> {
    if (locale === 'all') {
        const i18n = await pieceTranslationService.getAllLocales({ pieceMetadataId: piece.id })
        return { ...piece, i18n: i18n ?? piece.i18n }
    }
    const [translatedPiece] = await translatePieces({ pieces: [piece], locale })
    return translatedPiece
}

async function translatePieces({ pieces, locale }: TranslatePiecesParams): Promise<PieceMetadataSchema[]> {
    if (locale === LocalesEnum.ENGLISH) {
        return pieces.map((piece) => ({ ...piece, i18n: undefined }))
    }
    const translationsByPieceId = await pieceTranslationService.getForLocale({ pieceIds: pieces.map((piece) => piece.id), locale })
    return pieces.map((piece) => {
        const translations = translationsByPieceId.get(piece.id) ?? piece.i18n?.[locale]
        if (isNil(translations)) {
            return { ...piece, i18n: undefined }
        }
        const translated = pieceTranslation.translatePiece<PieceMetadataSchema>({
            piece: { ...piece, i18n: { [locale]: translations } },
            locale,
        })
        return { ...translated, i18n: undefined }
    })
}

const inflightFetches = new Map<string, Promise<unknown>>()

function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = inflightFetches.get(key) as Promise<T> | undefined
    if (!isNil(existing)) {
        return existing
    }
    const promise = (async () => {
        try {
            return await fn()
        }
        finally {
            inflightFetches.delete(key)
        }
    })()
    inflightFetches.set(key, promise)
    return promise
}

function loadRegistry(log: FastifyBaseLogger): Promise<PieceRegistryEntry[]> {
    return dedupe('registry-load', () => pieceCache(log).loadRegistry())
}

function filterRegistry(registry: PieceRegistryEntry[], params: { release: string | undefined, platformId: string | undefined }): PieceRegistryEntry[] {
    return registry
        .filter((piece) => filterPieceBasedOnType(params.platformId, piece))
        .filter((piece) => isNil(params.release) || isSupportedRelease(params.release, piece))
}

type ListParams = {
    projectId?: string
    platformId?: string
    includeHidden: boolean
    categories?: PieceCategory[]
    sortBy?: PieceSortBy
    orderBy?: PieceOrderBy
    searchQuery?: string
    suggestionType?: SuggestionType
    locale?: LocalesEnum
    audience?: PieceAudienceFilter
}

type CheckActionsExistParams = {
    actions: Record<string, string[]>
    platformId: string
}

type GetOrThrowParams = {
    name: string
    version?: string
    entityManager?: EntityManager
    projectId?: string
    platformId?: string
    locale?: LocalesEnum | 'all'
    visibility?: VisibilityPolicy | null
}

type GetVisibilityParams = {
    projectId: string | undefined
    platformId: string | undefined
}

type DeleteParams = {
    id: string
    platformId: string
}

type PieceAlreadyExistsErrorParams = {
    name: string
    version: string
}

type FindFlowsUsingPieceParams = {
    pieceName: string
    platformId: string
    log: FastifyBaseLogger
}

type FlowVersionUsageCandidate = {
    id: string
    flowId: string
    displayName: string
    projectId: string
    publishedVersionId: string | null
}

type PieceParams = {
    piece: PieceMetadataSchema
}

type PreviousVersionOfParams = {
    versions: Pick<PieceMetadataSchema, 'version'>[]
    version: string
}

type InsertPieceVersionParams = Omit<CreateParams, 'publishCacheRefresh' | 'projectId'>

type CreateParams = {
    pieceMetadata: PieceMetadata & { projectUsage?: number }
    platformId?: string
    projectId?: string
    packageType: PackageType
    pieceType: PieceType
    archiveId?: string
    publishCacheRefresh?: boolean
}

type UpdateUsage = {
    id: string
    usage: number
}

type GetExactPieceVersionParams = {
    name: string
    version: string
    platformId: PlatformId
}

type RegistryParams = {
    release: string
    platformId?: string
}

type FetchLatestPiecesParams = {
    platformId?: string
    locale?: LocalesEnum
    log: FastifyBaseLogger
}

type FetchPieceVersionParams = {
    pieceName: string
    version: string
    platformId?: string
    log: FastifyBaseLogger
}

type ToPieceMetadataModelSummaryParams<T extends PieceMetadataSchema | PieceMetadataModel> = {
    pieces: T[]
    originalPieces: T[]
    suggestionType?: SuggestionType
}

type LatestPieces = {
    pieces: PieceMetadataSchema[]
    untranslatedNames: Map<string, string>
}

type UntranslatedNamesOfParams = {
    originalPieces: PieceMetadataSchema[]
    translatedPieces: PieceMetadataSchema[]
}

type ResolveTranslationsParams = {
    piece: PieceMetadataSchema
    locale: LocalesEnum | 'all'
}

type TranslatePiecesParams = {
    pieces: PieceMetadataSchema[]
    locale: LocalesEnum
}

type PieceKey = {
    id: string
    name: string
    version: string
    platformId: string | null
    minimumSupportedRelease?: string
    maximumSupportedRelease?: string
}

export type CreatedPieceVersion = {
    piece: PieceMetadataSchema
    previousVersion: string | null
}
