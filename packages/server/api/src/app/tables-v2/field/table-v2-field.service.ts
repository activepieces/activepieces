import { ActivepiecesError, apId, ErrorCode, FieldType, isNil, TableV2Field, tryCatch } from '@activepieces/shared'
import { EntityManager, FindOptionsWhere, IsNull } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { dataTableDdl } from '../store/data-table-ddl'
import { tableV2Service } from '../table/table-v2.service'
import { tableV2Errors } from '../table-v2-errors'
import { TableV2FieldOptionEntity } from './table-v2-field-option.entity'
import { TableV2FieldEntity } from './table-v2-field.entity'

const fieldRepo = repoFactory(TableV2FieldEntity)
const optionRepo = repoFactory(TableV2FieldOptionEntity)

function fieldNotFound(fieldExternalId: string): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.ENTITY_NOT_FOUND,
        params: { entityType: 'field', entityId: fieldExternalId },
    })
}

async function countFields({ manager, tableId }: { manager: EntityManager, tableId: string }): Promise<{ fieldCount: number, nextPosition: number }> {
    const row = await fieldRepo(manager).createQueryBuilder('field')
        .select('COUNT(*)', 'fieldCount')
        .addSelect('COALESCE(MAX(field.position) + 1, 0)', 'nextPosition')
        .where('field.tableId = :tableId', { tableId })
        .andWhere('field.deleted IS NULL')
        .getRawOne<{ fieldCount: string, nextPosition: string }>()
    return { fieldCount: Number(row?.fieldCount ?? 0), nextPosition: Number(row?.nextPosition ?? 0) }
}

function nonSoftDeletedFields(where: FindOptionsWhere<TableV2FieldRow>): FindOptionsWhere<TableV2FieldRow> {
    return { ...where, deleted: IsNull() }
}

function assertFieldFits({ fieldCount }: { fieldCount: number }): void {
    const maxFields = system.getNumberOrThrow(AppSystemProp.MAX_FIELDS_PER_TABLE)
    if (fieldCount >= maxFields) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Max fields per table reached: ${maxFields}` },
        })
    }
}

export const tableV2FieldService = {
    async create({ projectId, tableExternalId, name, type, description, externalId, options }: CreateParams): Promise<TableV2Field> {
        const { data, error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
            const { fieldCount, nextPosition } = await countFields({ manager, tableId: table.id })
            assertFieldFits({ fieldCount })
            const field = await fieldRepo(manager).save({
                id: apId(),
                tableId: table.id,
                externalId: externalId ?? apId(),
                name,
                type,
                description: description ?? null,
                position: nextPosition,
            })
            if (type === FieldType.STATIC_DROPDOWN && !isNil(options) && options.length > 0) {
                await optionRepo(manager).insert(options.map((value, position) => ({
                    id: apId(),
                    fieldId: field.id,
                    value,
                    color: null,
                    position,
                })))
            }
            await dataTableDdl.addField({ manager, tableId: table.id, fieldId: field.id, type })
            return field
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id or option value already exists in this Table.' })
        }
        return data
    },

    async getAll({ tableId, manager }: GetAllParams): Promise<TableV2Field[]> {
        if (isNil(tableId) || tableId.length === 0) {
            throw new Error('Tables v2 tenant check refused empty values: tableId')
        }
        return fieldRepo(manager).find({
            where: nonSoftDeletedFields({ tableId }),
            order: { position: 'ASC', id: 'ASC' },
        })
    },

    async delete({ projectId, tableExternalId, fieldExternalId }: DeleteParams): Promise<void> {
        const { error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
            const field = await fieldRepo(manager).findOneBy(nonSoftDeletedFields({ tableId: table.id, externalId: fieldExternalId }))
            if (isNil(field)) {
                throw fieldNotFound(fieldExternalId)
            }
            await fieldRepo(manager).update({ id: field.id, tableId: table.id }, { deleted: () => 'now()' })
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id already exists in this Table.' })
        }
    },

}

type TableV2FieldRow = TableV2Field & { deleted: Date | null }

type CreateParams = {
    projectId: string
    tableExternalId: string
    name: string
    type: FieldType
    description?: string | null
    externalId?: string
    options?: string[]
}

type GetAllParams = {
    tableId: string
    manager?: EntityManager
}

type DeleteParams = {
    projectId: string
    tableExternalId: string
    fieldExternalId: string
}
