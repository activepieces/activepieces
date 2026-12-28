import { ActivepiecesError, apId, ErrorCode, isNil, kebabCase, SeekPage, spreadIfDefined, tryCatch } from '@activepieces/core-utils'
import { CreatePieceSetRequestBody, PieceSelection, PieceSet, PieceSetConfig, pieceSetConfigUtil, requiredActionsUtil, UpdatePieceSetRequestBody } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, In } from 'typeorm'
import { repoFactory } from '../../../core/db/repo-factory'
import { transaction } from '../../../core/db/transaction'
import { isUniqueViolation } from '../../../core/db/unique-violation'
import { distributedLock } from '../../../database/redis-connections'
import { buildPaginator } from '../../../helper/pagination/build-paginator'
import { paginationHelper } from '../../../helper/pagination/pagination-utils'
import { projectRepo } from '../../../project/project-repo'
import { PieceSetEntity } from './piece-set.entity'

export const pieceSetRepo = repoFactory(PieceSetEntity)

const MAX_PIECE_SET_PAGE_SIZE = 100

type ListParams = {
    platformId: string
    cursor?: string
    limit?: number
    name?: string
}

type GetOneParams = {
    id: string
    platformId: string
}

type CreateParams = CreatePieceSetRequestBody & {
    platformId: string
    isDefault?: boolean
    generatedForProjectId?: string | null
    key?: string | null
    config?: PieceSetConfig
}

type UpdateParams = {
    id: string
    platformId: string
    request: UpdatePieceSetRequestBody
}

type DeleteParams = {
    id: string
    platformId: string
}

type GetForProjectParams = {
    projectId: string
    platformId: string
}

type AssignProjectParams = {
    pieceSet: PieceSet
    projectId: string
    entityManager?: EntityManager
}

type AssignProjectsParams = {
    pieceSetId: string
    platformId: string
    projectIds: string[]
    entityManager?: EntityManager
}

export const pieceSetService = (log: FastifyBaseLogger) => ({
    async getOrCreateDefaultPieceSet(platformId: string): Promise<PieceSet> {
        const existing = await pieceSetRepo().findOneBy({ platformId, isDefault: true })
        if (!isNil(existing)) return existing

        return distributedLock(log).runExclusive({
            key: `piece_set_default_${platformId}`,
            timeoutInSeconds: 60,
            fn: async () => {
                const existing = await pieceSetRepo().findOneBy({ platformId, isDefault: true })
                if (!isNil(existing)) return existing

                await pieceSetRepo().save(pieceSetConfigUtil.buildDefaultSet(platformId))
                return pieceSetRepo().findOneByOrFail({ platformId, isDefault: true })
            },
        })
    },

    async getForProject({ projectId, platformId }: GetForProjectParams): Promise<PieceSet> {
        const project = await projectRepo().findOneBy({ id: projectId, platformId })
        const pieceSetId = project?.pieceSetId ?? null
        const assigned = isNil(pieceSetId) ? null : await pieceSetRepo().findOneBy({ id: pieceSetId, platformId })
        return isNil(assigned) ? this.getOrCreateDefaultPieceSet(platformId) : assigned
    },

    async list({ platformId, cursor, limit = 10, name }: ListParams): Promise<SeekPage<PieceSet>> {
        const boundedLimit = Math.min(limit, MAX_PIECE_SET_PAGE_SIZE)
        const decodedCursor = paginationHelper.decodeCursor(cursor ?? null)
        const paginator = buildPaginator({
            entity: PieceSetEntity,
            query: {
                limit: boundedLimit,
                order: 'ASC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = pieceSetRepo().createQueryBuilder('piece_set').where({ platformId })
        if (name) {
            queryBuilder.andWhere('piece_set.name ILIKE :name', { name: `%${escapeLikeBackslashes(name)}%` })
        }
        const { data, cursor: newCursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage<PieceSet>(data, newCursor)
    },

    async getOne({ id, platformId }: GetOneParams): Promise<PieceSet> {
        const set = await pieceSetRepo().findOneBy({ id, platformId })
        if (isNil(set)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'PieceSet', entityId: id },
            })
        }
        return set
    },

    async create({ platformId, name, key, isDefault = false, generatedForProjectId = null, config, pieces }: CreateParams): Promise<PieceSet> {
        const id = apId()
        const { error } = await tryCatch(() => pieceSetRepo().save({
            id,
            platformId,
            name,
            key: resolveKey({ key, name }),
            isDefault,
            generatedForProjectId,
            config: config ?? buildInitialConfig({ pieces }),
        }))
        if (error) {
            rethrowKeyConflict(error)
        }
        return pieceSetRepo().findOneByOrFail({ id })
    },

    nextConfigOrThrow,

    async update({ id, platformId, request }: UpdateParams): Promise<PieceSet> {
        const existing = await this.getOne({ id, platformId })

        const updatedConfig = nextConfigOrThrow({ current: existing.config, request })

        const { error } = await tryCatch(() => pieceSetRepo().update({ id, platformId }, {
            ...spreadIfDefined('name', request.name),
            ...(request.key !== undefined ? { key: resolveKey({ key: request.key, name: request.name ?? existing.name }) } : {}),
            config: updatedConfig,
        }))
        if (error) {
            rethrowKeyConflict(error)
        }

        return this.getOne({ id, platformId })
    },

    async delete({ id, platformId }: DeleteParams): Promise<void> {
        const set = await this.getOne({ id, platformId })

        if (set.isDefault) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Cannot delete the default piece set' },
            })
        }

        const defaultSet = await this.getOrCreateDefaultPieceSet(platformId)

        await transaction(async (em) => {
            await em
                .createQueryBuilder()
                .update('project')
                .set({ pieceSetId: defaultSet.id })
                .where('"pieceSetId" = :pieceSetId', { pieceSetId: id })
                .andWhere('"platformId" = :platformId', { platformId })
                .execute()

            await em.delete(PieceSetEntity, { id, platformId })
        })
    },

    async duplicate({ id, platformId, name }: GetOneParams & { name: string }): Promise<PieceSet> {
        const original = await this.getOne({ id, platformId })
        return this.create({
            platformId,
            name,
            key: undefined,
            isDefault: false,
            generatedForProjectId: null,
            config: original.config,
        })
    },

    // Takes the fetched set (not an id) so hot paths like managed-authn skip a redundant validation query
    async assignProject({ pieceSet, projectId, entityManager }: AssignProjectParams): Promise<void> {
        const repo = entityManager
            ? entityManager.getRepository('project')
            : pieceSetRepo().manager.getRepository('project')

        await repo.update({ id: projectId, platformId: pieceSet.platformId }, { pieceSetId: pieceSet.id })
    },

    async assignProjects({ pieceSetId, platformId, projectIds, entityManager }: AssignProjectsParams): Promise<void> {
        if (projectIds.length === 0) return

        await this.getOne({ id: pieceSetId, platformId })

        const repo = entityManager
            ? entityManager.getRepository('project')
            : pieceSetRepo().manager.getRepository('project')

        await repo.update({ id: In(projectIds), platformId }, { pieceSetId })
    },

    async removeProjectAssignment({ pieceSetId, platformId, projectId }: { pieceSetId: string, platformId: string, projectId: string }): Promise<void> {
        const set = await this.getOne({ id: pieceSetId, platformId })
        if (set.isDefault) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'Cannot remove project from the default piece set' },
            })
        }
        const defaultSet = await this.getOrCreateDefaultPieceSet(platformId)
        await pieceSetRepo().manager.getRepository('project').update(
            { id: projectId, platformId, pieceSetId },
            { pieceSetId: defaultSet.id },
        )
    },
})

function nextConfigOrThrow({ current, request }: { current: PieceSet['config'], request: UpdateParams['request'] }): PieceSet['config'] {
    const updatedConfig = pieceSetConfigUtil.applyUpdate({ current, request })
    const excludedRequired = requiredActionsUtil.findExcludedRequiredActions({ config: updatedConfig, requiredActions: request.requiredActions?.actions ?? {} })
    if (Object.keys(excludedRequired).length > 0) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: requiredActionsUtil.buildExcludedRequiredActionsErrorMessage(excludedRequired) },
        })
    }
    return updatedConfig
}

function buildInitialConfig({ pieces }: { pieces?: PieceSelection }): PieceSetConfig {
    const config = pieceSetConfigUtil.emptyConfig()
    return isNil(pieces) ? config : { ...config, pieces }
}

function resolveKey({ key, name }: { key?: string | null, name: string }): string {
    if (!isNil(key) && key.trim().length > 0) {
        return key
    }
    return `${kebabCase(name)}-${apId().slice(0, 8)}`
}

function escapeLikeBackslashes(value: string): string {
    return value.replace(/\\/g, '\\\\')
}

function rethrowKeyConflict(error: unknown): never {
    if (isUniqueViolation(error)) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'Piece set key already used' },
        })
    }
    throw error
}
