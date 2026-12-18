import { ActivepiecesError, apId, chunk, CreateTableV2FieldRequest, ErrorCode, FieldType, isNil, spreadIfDefined, TableV2Field, TableV2FieldOption, tryCatch, UpdateTableV2FieldRequest } from '@activepieces/shared'
import { EntityManager, FindOptionsWhere, In, IsNull } from 'typeorm'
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
const OPTION_INSERT_BATCH_SIZE = 5000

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

function assertFieldsFit({ fieldCount, addedCount }: { fieldCount: number, addedCount: number }): void {
    const maxFields = system.getNumberOrThrow(AppSystemProp.MAX_FIELDS_PER_TABLE)
    if (fieldCount + addedCount > maxFields) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: `Max fields per table reached: ${maxFields}` },
        })
    }
}

function buildFieldRow({ tableId, definition, position }: BuildFieldRowParams): NewFieldRow {
    return {
        id: apId(),
        tableId,
        externalId: definition.externalId ?? apId(),
        name: definition.name,
        type: definition.type,
        description: definition.description ?? null,
        position,
    }
}

function buildOptionRows({ fieldId, definition }: BuildOptionRowsParams): NewOptionRow[] {
    const values = definition.type === FieldType.STATIC_DROPDOWN ? definition.settings?.options ?? [] : []
    return values.map((value, position) => ({ id: apId(), fieldId, value, color: null, position }))
}

async function insertOptionRows({ manager, optionRows }: InsertOptionRowsParams): Promise<void> {
    for (const batch of chunk(optionRows, OPTION_INSERT_BATCH_SIZE)) {
        await optionRepo(manager).insert(batch)
    }
}

async function saveField({ manager, tableId, definition, position }: SaveFieldParams): Promise<TableV2Field> {
    const field = await fieldRepo(manager).save(buildFieldRow({ tableId, definition, position }))
    await insertOptionRows({ manager, optionRows: buildOptionRows({ fieldId: field.id, definition }) })
    return field
}

async function renumberFields({ manager, tableId, orderedFieldIds }: RenumberFieldsParams): Promise<void> {
    await fieldRepo(manager).query(
        `
        UPDATE "table_v2_field" AS f
        SET "position" = ordering.ord - 1
        FROM unnest($1::text[]) WITH ORDINALITY AS ordering(id, ord)
        WHERE f."id" = ordering.id
          AND f."tableId" = $2
          AND f."position" IS DISTINCT FROM ordering.ord - 1
        `,
        [orderedFieldIds, tableId],
    )
}

export const tableV2FieldService = {
    async create({ projectId, tableExternalId, field: definition }: CreateParams): Promise<TableV2Field> {
        const { data, error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
            const { fieldCount, nextPosition } = await countFields({ manager, tableId: table.id })
            assertFieldsFit({ fieldCount, addedCount: 1 })
            const field = await saveField({ manager, tableId: table.id, definition, position: nextPosition })
            await dataTableDdl.addField({ manager, tableId: table.id, fieldId: field.id, type: definition.type })
            return field
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id or option value already exists in this Table.' })
        }
        return data
    },

    async saveAllInNewTable({ manager, tableId, fields }: SaveAllInNewTableParams): Promise<NewFieldRow[]> {
        assertFieldsFit({ fieldCount: 0, addedCount: fields.length })
        if (fields.length === 0) {
            return []
        }
        const planned = fields.map((definition, position) => {
            const fieldRow = buildFieldRow({ tableId, definition, position })
            return { fieldRow, optionRows: buildOptionRows({ fieldId: fieldRow.id, definition }) }
        })
        const fieldRows = planned.map(({ fieldRow }) => fieldRow)
        await fieldRepo(manager).insert(fieldRows)
        await insertOptionRows({ manager, optionRows: planned.flatMap(({ optionRows }) => optionRows) })
        return fieldRows
    },

    async list({ projectId, tableExternalId }: ListParams): Promise<TableV2Field[]> {
        const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId })
        return tableV2FieldService.getAll({ tableId: table.id })
    },

    async update({ projectId, tableExternalId, fieldExternalId, request }: UpdateParams): Promise<TableV2Field> {
        const { name, position } = request
        const { data, error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
            const fields = await tableV2FieldService.getAll({ tableId: table.id, manager })
            const field = fields.find((candidate) => candidate.externalId === fieldExternalId)
            if (isNil(field)) {
                throw fieldNotFound(fieldExternalId)
            }
            if (field.type !== request.type) {
                throw new ActivepiecesError({
                    code: ErrorCode.VALIDATION,
                    params: { message: `Field "${field.name}" is a ${field.type} Field, not ${request.type}. Send its own type; changing a Field's type is not supported yet.` },
                })
            }
            const changes = { ...spreadIfDefined('name', name) }
            if (Object.keys(changes).length > 0) {
                await fieldRepo(manager).update({ id: field.id, tableId: table.id }, changes)
            }
            if (!isNil(position)) {
                const others = fields.filter((candidate) => candidate.id !== field.id)
                const target = Math.min(position, others.length)
                const ordered = [...others.slice(0, target), field, ...others.slice(target)]
                await renumberFields({ manager, tableId: table.id, orderedFieldIds: ordered.map((candidate) => candidate.id) })
            }
            return field
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id already exists in this Table.' })
        }
        return fieldRepo().findOneByOrFail({ id: data.id, tableId: data.tableId })
    },

    async listOptions({ manager, fieldIds }: ListOptionsParams): Promise<TableV2FieldOption[]> {
        if (fieldIds.length === 0) {
            return []
        }
        return optionRepo(manager).find({ where: { fieldId: In(fieldIds), deleted: IsNull() } })
    },

    async countSoftDeletedOptionsByFieldId({ manager, fieldIds }: ListOptionsParams): Promise<Map<string, number>> {
        if (fieldIds.length === 0) {
            return new Map()
        }
        const softDeletedOptionCountRows = await optionRepo(manager).createQueryBuilder('option')
            .select('option.fieldId', 'fieldId')
            .addSelect('COUNT(*)', 'softDeletedOptionCount')
            .where('option.fieldId IN (:...fieldIds)', { fieldIds })
            .andWhere('option.deleted IS NOT NULL')
            .groupBy('option.fieldId')
            .getRawMany<{ fieldId: string, softDeletedOptionCount: string }>()
        return new Map(softDeletedOptionCountRows.map((row) => [row.fieldId, Number(row.softDeletedOptionCount)]))
    },

    async addOptions({ manager, fieldId, values }: AddOptionsParams): Promise<void> {
        const row = await optionRepo(manager).createQueryBuilder('option')
            .select('COALESCE(MAX(option.position), -1)', 'maxPosition')
            .where('option.fieldId = :fieldId', { fieldId })
            .getRawOne<{ maxPosition: string }>()
        const maxPosition = Number(row?.maxPosition ?? -1)
        await optionRepo(manager).createQueryBuilder()
            .insert()
            .values(values.map((value, index) => ({ id: apId(), fieldId, value, color: null, position: maxPosition + 1 + index })))
            .orIgnore()
            .execute()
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

type RenumberFieldsParams = {
    manager: EntityManager
    tableId: string
    orderedFieldIds: string[]
}

type TableV2FieldRow = TableV2Field & { deleted: Date | null }

type CreateParams = {
    projectId: string
    tableExternalId: string
    field: CreateTableV2FieldRequest
}

type SaveAllInNewTableParams = {
    manager: EntityManager
    tableId: string
    fields: CreateTableV2FieldRequest[]
}

type SaveFieldParams = {
    manager: EntityManager
    tableId: string
    definition: CreateTableV2FieldRequest
    position: number
}

type BuildFieldRowParams = {
    tableId: string
    definition: CreateTableV2FieldRequest
    position: number
}

type BuildOptionRowsParams = {
    fieldId: string
    definition: CreateTableV2FieldRequest
}

type InsertOptionRowsParams = {
    manager: EntityManager
    optionRows: NewOptionRow[]
}

type NewFieldRow = Omit<TableV2Field, 'created' | 'updated'>

type NewOptionRow = Omit<TableV2FieldOption, 'created' | 'updated'>

type ListParams = {
    projectId: string
    tableExternalId: string
}

type UpdateParams = {
    projectId: string
    tableExternalId: string
    fieldExternalId: string
    request: UpdateTableV2FieldRequest
}

type ListOptionsParams = {
    manager: EntityManager
    fieldIds: string[]
}

type AddOptionsParams = {
    manager: EntityManager
    fieldId: string
    values: string[]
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
