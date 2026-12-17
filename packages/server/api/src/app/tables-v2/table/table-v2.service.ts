import { ActivepiecesError, apId, ErrorCode, isNil, TableV2, tryCatch } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { dataTableDdl } from '../store/data-table-ddl'
import { TABLES_V2_LOCK_TIMEOUT } from '../store/tables-v2-transactions-helper'
import { tableV2Errors } from '../table-v2-errors'
import { TableV2Entity } from './table-v2.entity'

const tableRepo = repoFactory(TableV2Entity)

export const tableV2Service = {
    async create({ projectId, name, externalId, folderId }: CreateParams): Promise<TableV2> {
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
        const { error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId, manager })
            await tableRepo(manager).delete({ id: table.id, projectId })
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Table with this external id already exists in this project.' })
        }
    },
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
