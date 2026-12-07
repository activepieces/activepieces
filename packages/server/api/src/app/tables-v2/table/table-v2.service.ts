import { ActivepiecesError, apId, ErrorCode, isNil, SeekPage, spreadIfDefined, TableV2, tryCatch, UncategorizedFolderId } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { EntityManager, ILike, In, IsNull } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { flowFolderService } from '../../flows/folder/folder.service'
import { buildPaginator } from '../../helper/pagination/build-paginator'
import { paginationHelper } from '../../helper/pagination/pagination-utils'
import { CURSOR_SELECT_PREFIX } from '../../helper/pagination/paginator'
import { dataTableDdl } from '../store/data-table-ddl'
import { sqlNames } from '../store/sql-names'
import { TABLES_V2_LOCK_TIMEOUT } from '../store/tables-v2-transactions-helper'
import { tableV2Errors } from '../table-v2-errors'
import { TableV2Entity } from './table-v2.entity'

const tableRepo = repoFactory(TableV2Entity)
const DEFAULT_PAGE_SIZE = 100

export const tableV2Service = {
    async create({ projectId, name, externalId, folderId, log }: CreateParams): Promise<TableV2> {
        await assertFolderInProject({ projectId, folderId, log })
        const { data, error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableRepo(manager).save({
                id: apId(),
                projectId,
                folderId: folderId ?? null,
                externalId: externalId ?? apId(),
                name,
                trigger: null,
                status: null,
                recordCount: 0,
                sourceTableId: null,
            })
            await dataTableDdl.createDataTable({ manager, tableId: table.id })
            return table
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Table with this external id already exists in this project.' })
        }
        return data
    },

    async countRecordsByPlatform({ platformId, manager }: CountRecordsByPlatformParams): Promise<number> {
        const result = await tableRepo(manager)
            .createQueryBuilder('t')
            .select('COALESCE(SUM(t."recordCount"), 0)', 'recordsCount')
            .innerJoin('project', 'p', 'p."id" = t."projectId"')
            .where('p."platformId" = :platformId AND p."deleted" IS NULL', { platformId })
            .getRawOne<{ recordsCount: string }>()
        return Number(result?.recordsCount ?? 0)
    },

    async list({ projectId, cursor, limit, name, externalIds, folderId, folderIds, sortBy, order }: ListParams): Promise<SeekPage<TableV2>> {
        assertNotEmpty({ projectId })
        assertSortIsNotCombinedWithCursor({ sortBy, cursor })
        const decodedCursor = paginationHelper.decodeCursor(cursor ?? null)
        const paginator = buildPaginator({
            entity: TableV2Entity,
            query: {
                limit: limit ?? DEFAULT_PAGE_SIZE,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const query = tableRepo().createQueryBuilder('table_v2').where({
            projectId,
            ...spreadIfDefined('name', isNil(name) ? undefined : ILike(`%${sqlNames.escapeLikePattern(name)}%`)),
            ...spreadIfDefined('externalId', isNil(externalIds) ? undefined : In(externalIds)),
            ...spreadIfDefined('folderId', isNil(folderId) ? undefined : folderId === UncategorizedFolderId ? IsNull() : folderId),
        })
        if (!isNil(folderIds)) {
            query.andWhere({ folderId: In(folderIds) })
        }
        if (!isNil(sortBy)) {
            const nameSortAlias = `${CURSOR_SELECT_PREFIX}name`
            query.addSelect('LOWER(COALESCE("table_v2"."name", \'\'))', nameSortAlias)
            query.addOrderBy(nameSortAlias, order ?? 'ASC')
        }
        const { data, cursor: nextCursor } = await paginator.paginate(query)
        return paginationHelper.createPage(data, isNil(sortBy) ? nextCursor : null)
    },

    async update({ projectId, externalId, name, folderId: requestFolderId, log }: UpdateParams): Promise<TableV2> {
        const folderId = requestFolderId === UncategorizedFolderId ? null : requestFolderId
        await assertFolderInProject({ projectId, folderId, log })
        const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId })
        await tableRepo().update({ id: table.id, projectId }, {
            ...spreadIfDefined('name', name),
            folderId,
        })
        return tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId })
    },

    async getOneByExternalIdOrThrow({ projectId, externalId, manager }: GetOneByExternalIdParams): Promise<TableV2> {
        assertNotEmpty({ projectId, externalId })
        const table = await tableRepo(manager).findOneBy({ projectId, externalId })
        if (isNil(table)) {
            throw tableNotFound(externalId)
        }
        return table
    },

    async lockOneByExternalIdOrThrow({ projectId, externalId, manager }: LockOneByExternalIdParams): Promise<TableV2> {
        assertNotEmpty({ projectId, externalId })
        const table = await tableV2Service.lockOne({ where: { projectId, externalId }, manager })
        if (isNil(table)) {
            throw tableNotFound(externalId)
        }
        return table
    },

    async lockOne({ where, manager }: LockOneParams): Promise<TableV2 | null> {
        await manager.query(`SET LOCAL lock_timeout = '${TABLES_V2_LOCK_TIMEOUT}'`)
        return tableRepo(manager).findOne({ where, lock: { mode: 'pessimistic_write' } })
    },

    async delete({ projectId, externalId }: DeleteParams): Promise<void> {
        const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId })
        await tableRepo().delete({ id: table.id, projectId })
    },
}

async function assertFolderInProject({ projectId, folderId, log }: AssertFolderParams): Promise<void> {
    if (!isNil(folderId)) {
        await flowFolderService(log).getOneOrThrow({ projectId, folderId })
    }
}

function assertNotEmpty(values: Record<string, string | null | undefined>): void {
    const empty = Object.entries(values).filter(([, value]) => isNil(value) || value.length === 0)
    if (empty.length > 0) {
        throw new Error(`Tables v2 tenant check refused empty values: ${empty.map(([key]) => key).join(', ')}`)
    }
}

function tableNotFound(externalId: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'table', entityId: externalId },
    })
}

type CreateParams = {
    projectId: string
    name: string
    externalId?: string
    folderId?: string | null
    log: FastifyBaseLogger
}

function assertSortIsNotCombinedWithCursor({ sortBy, cursor }: { sortBy: 'NAME' | undefined, cursor: string | undefined }): void {
    if (isNil(sortBy) || isNil(cursor)) {
        return
    }
    throw new ActivepiecesError({
        code: ErrorCode.GENERIC_ERROR,
        params: { message: 'sortBy cannot be combined with cursor' },
    })
}

type ListParams = {
    projectId: string
    cursor?: string
    limit?: number
    name?: string
    externalIds?: string[]
    folderId?: string
    folderIds?: string[]
    sortBy?: 'NAME'
    order?: 'ASC' | 'DESC'
}

type UpdateParams = {
    projectId: string
    externalId: string
    name?: string
    folderId?: string | null
    log: FastifyBaseLogger
}

type AssertFolderParams = {
    projectId: string
    folderId?: string | null
    log: FastifyBaseLogger
}

type CountRecordsByPlatformParams = {
    platformId: string
    manager: EntityManager
}

type GetOneByExternalIdParams = {
    projectId: string
    externalId: string
    manager?: EntityManager
}

type LockOneByExternalIdParams = {
    projectId: string
    externalId: string
    manager: EntityManager
}

type LockOneParams = {
    where: { id: string } | { projectId: string, externalId: string }
    manager: EntityManager
}

type DeleteParams = {
    projectId: string
    externalId: string
}
