import { ActivepiecesError, ApId, apId, ColorName, CreateTableV2FieldRequest, ErrorCode, FieldType, isNil, spreadIfDefined, spreadIfNotUndefined, TABLE_V2_OPTION_LIMITS, TableV2Field, TableV2FieldOption, TableV2FieldResponse, tryCatch, UpdateTableV2FieldRequest } from '@activepieces/shared'
import { EntityManager, FindOptionsWhere, In, IsNull, Not } from 'typeorm'
import { repoFactory } from '../../core/db/repo-factory'
import { transaction } from '../../core/db/transaction'
import { system } from '../../helper/system/system'
import { AppSystemProp } from '../../helper/system/system-props'
import { dataTableDdl } from '../store/data-table-ddl'
import { tableV2Service } from '../table/table-v2.service'
import { tableV2Errors } from '../table-v2-errors'
import { tableV2Security } from '../table-v2-security'
import { TableV2FieldOptionEntity } from './table-v2-field-option.entity'
import { TableV2FieldEntity } from './table-v2-field.entity'

const fieldRepo = repoFactory(TableV2FieldEntity)
const optionRepo = repoFactory(TableV2FieldOptionEntity)

async function getResponse({ fieldId, tableId }: { fieldId: string, tableId: string }): Promise<TableV2FieldResponse> {
    const field = await fieldRepo().findOneOrFail({
        where: nonSoftDeletedFields({ id: fieldId, tableId }),
        relations: { options: true },
        order: { options: { position: 'ASC', id: 'ASC' } },
    })
    return toFieldResponse(field)
}

function toFieldResponse({ options, ...field }: TableV2FieldWithOptions): TableV2FieldResponse {
    switch (field.type) {
        case FieldType.STATIC_DROPDOWN:
            return {
                ...field,
                type: field.type,
                options: options.filter((option) => isNil(option.deleted)).map((option) => ({ id: option.id, value: option.value, color: option.color })),
            }
        case FieldType.TEXT:
        case FieldType.NUMBER:
        case FieldType.DATE:
        case FieldType.DATETIME:
            return { ...field, type: field.type }
    }
}

async function replaceOptions({ manager, fieldId, options, callerIsUser }: ReplaceOptionsParams): Promise<void> {
    const all = await optionRepo(manager).find({ where: { fieldId } })
    const storedOptionIds = new Set(all.map((option) => option.id))
    const nonSoftDeletedOptionIds = new Set(all.filter((option) => isNil(option.deleted)).map((option) => option.id))
    const keptIds = options.flatMap((option) => isNil(option.id) ? [] : [option.id])
    const chosenIds = keptIds.filter((id) => !nonSoftDeletedOptionIds.has(id))
    const invalidId = chosenIds.find((id) => !ApId.safeParse(id).success && !storedOptionIds.has(id))
    if (!isNil(invalidId)) {
        throw invalidOptions(`Option ${invalidId} is not an option of this Field.`)
    }
    tableV2Security.assertOnlyUsersChooseIds({ callerIsUser, choosesIds: chosenIds.length > 0, idOwner: 'an option' })
    if (new Set(keptIds).size !== keptIds.length) {
        throw invalidOptions('Each option id can appear only once.')
    }
    const isStored = (option: DropdownOptionUpdate): boolean => !isNil(option.id) && storedOptionIds.has(option.id)
    const addedCount = options.filter((option) => !isStored(option)).length
    if (all.length + addedCount > TABLE_V2_OPTION_LIMITS.maxPerField) {
        throw invalidOptions(`A Field holds at most ${TABLE_V2_OPTION_LIMITS.maxPerField} options, counting deleted options that are not cleaned up yet.`)
    }
    const removedIds = [...nonSoftDeletedOptionIds].filter((id) => !keptIds.includes(id))
    if (removedIds.length > 0) {
        await optionRepo(manager).update({ fieldId, id: In(removedIds) }, { deleted: () => 'now()' })
    }
    const storedColorById = new Map<string | undefined, ColorName | null | undefined>(all.map((option) => [option.id, option.color]))
    const positioned = options.map((option, position) => ({
        ...option,
        position,
        color: option.color === undefined ? storedColorById.get(option.id) ?? null : option.color,
    }))
    const kept = positioned.flatMap((option) => isStored(option) && !isNil(option.id) ? [{ ...option, id: option.id }] : [])
    if (kept.length > 0) {
        await optionRepo(manager).query(
            'UPDATE "table_v2_field_option" SET "value" = "id", "deleted" = NULL WHERE "fieldId" = $1 AND "id" = ANY($2::text[])',
            [fieldId, kept.map((option) => option.id)],
        )
        await optionRepo(manager).query(
            `
            UPDATE "table_v2_field_option" AS o
            SET "value" = input.value, "color" = input.color, "position" = input.position
            FROM unnest($2::text[], $3::text[], $4::text[], $5::int[]) AS input(id, value, color, position)
            WHERE o."fieldId" = $1 AND o."id" = input.id
            `,
            [fieldId, kept.map((option) => option.id), kept.map((option) => option.value), kept.map((option) => option.color), kept.map((option) => option.position)],
        )
    }
    const added = positioned.filter((option) => !isStored(option))
    if (added.length > 0) {
        const { error } = await tryCatch(() => optionRepo(manager).insert(added.map((option) => ({
            id: option.id ?? apId(),
            fieldId,
            value: option.value,
            color: option.color,
            position: option.position,
        }))))
        if (error !== null) {
            throw tableV2Errors.isUniqueViolation(error) ? invalidOptions('This option id is already used by another Field.') : error
        }
    }
}

function invalidOptions(message: string): ActivepiecesError {
    return new ActivepiecesError({ code: ErrorCode.VALIDATION, params: { message } })
}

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
    async create({ projectId, tableExternalId, field: definition }: CreateParams): Promise<TableV2FieldResponse> {
        const options = definition.type === FieldType.STATIC_DROPDOWN ? definition.settings?.options ?? [] : []
        const { data, error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
            const { fieldCount, nextPosition } = await countFields({ manager, tableId: table.id })
            assertFieldFits({ fieldCount })
            const field = await fieldRepo(manager).save({
                id: apId(),
                tableId: table.id,
                externalId: definition.externalId ?? apId(),
                name: definition.name,
                type: definition.type,
                description: definition.description ?? null,
                position: nextPosition,
            })
            if (options.length > 0) {
                await optionRepo(manager).insert(options.map((value, position) => ({
                    id: apId(),
                    fieldId: field.id,
                    value,
                    color: null,
                    position,
                })))
            }
            await dataTableDdl.addField({ manager, tableId: table.id, fieldId: field.id, type: definition.type })
            return field
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id or option value already exists in this Table.' })
        }
        return getResponse({ fieldId: data.id, tableId: data.tableId })
    },

    async list({ projectId, tableExternalId }: ListParams): Promise<TableV2FieldResponse[]> {
        const table = await tableV2Service.getOneByExternalIdOrThrow({ projectId, externalId: tableExternalId })
        const fields = await fieldRepo().find({
            where: nonSoftDeletedFields({ tableId: table.id }),
            relations: { options: true },
            order: { position: 'ASC', id: 'ASC', options: { position: 'ASC', id: 'ASC' } },
        })
        return fields.map(toFieldResponse)
    },

    async update({ projectId, tableExternalId, fieldExternalId, request, callerIsUser }: UpdateParams): Promise<TableV2FieldResponse> {
        const { name, description, position } = request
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
            const options = request.type === FieldType.STATIC_DROPDOWN ? request.settings?.options : undefined
            if (!isNil(options)) {
                await replaceOptions({ manager, fieldId: field.id, options, callerIsUser })
            }
            const changes = { ...spreadIfDefined('name', name), ...spreadIfNotUndefined('description', description) }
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
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id or option value already exists in this Table.' })
        }
        return getResponse({ fieldId: data.id, tableId: data.tableId })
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
            const fields = await tableV2FieldService.getAll({ tableId: table.id, manager })
            const field = fields.find((candidate) => candidate.externalId === fieldExternalId)
            if (isNil(field)) {
                throw fieldNotFound(fieldExternalId)
            }
            await fieldRepo(manager).update({ id: field.id, tableId: table.id }, { deleted: () => 'now()' })
            const remainingFieldIds = fields.filter((candidate) => candidate.id !== field.id).map((candidate) => candidate.id)
            await renumberFields({ manager, tableId: table.id, orderedFieldIds: remainingFieldIds })
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id already exists in this Table.' })
        }
    },

    async restore({ projectId, tableExternalId, fieldExternalId }: DeleteParams): Promise<TableV2FieldResponse> {
        const { data, error } = await tryCatch(() => transaction(async (manager) => {
            const table = await tableV2Service.lockOneByExternalIdOrThrow({ projectId, externalId: tableExternalId, manager })
            const softDeletedField = await fieldRepo(manager).findOne({
                where: { tableId: table.id, externalId: fieldExternalId, deleted: Not(IsNull()) },
                order: { deleted: 'DESC', id: 'ASC' },
            })
            if (isNil(softDeletedField)) {
                throw fieldNotFound(fieldExternalId)
            }
            const nonSoftDeletedFieldsOfTable = await tableV2FieldService.getAll({ tableId: table.id, manager })
            if (nonSoftDeletedFieldsOfTable.some((candidate) => candidate.externalId === fieldExternalId)) {
                throw new ActivepiecesError({
                    code: ErrorCode.VALIDATION,
                    params: { message: `A Field with the external id "${fieldExternalId}" already exists in this Table, so the deleted one cannot be restored.` },
                })
            }
            assertFieldFits({ fieldCount: nonSoftDeletedFieldsOfTable.length })
            await fieldRepo(manager).update({ id: softDeletedField.id, tableId: table.id }, { deleted: null })
            const restoredFieldPosition = Math.min(softDeletedField.position, nonSoftDeletedFieldsOfTable.length)
            const fieldsInRestoredOrder = [...nonSoftDeletedFieldsOfTable.slice(0, restoredFieldPosition), softDeletedField, ...nonSoftDeletedFieldsOfTable.slice(restoredFieldPosition)]
            await renumberFields({ manager, tableId: table.id, orderedFieldIds: fieldsInRestoredOrder.map((candidate) => candidate.id) })
            return softDeletedField
        }))
        if (error !== null) {
            throw tableV2Errors.toTableV2Error({ error, duplicateMessage: 'A Field with this external id already exists in this Table.' })
        }
        return getResponse({ fieldId: data.id, tableId: data.tableId })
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

type ListParams = {
    projectId: string
    tableExternalId: string
}

type UpdateParams = {
    projectId: string
    tableExternalId: string
    fieldExternalId: string
    request: UpdateTableV2FieldRequest
    callerIsUser: boolean
}

type ListOptionsParams = {
    manager: EntityManager
    fieldIds: string[]
}

type TableV2FieldWithOptions = TableV2Field & {
    options: (TableV2FieldOption & { deleted: Date | null })[]
}

type ReplaceOptionsParams = {
    manager: EntityManager
    fieldId: string
    options: DropdownOptionUpdate[]
    callerIsUser: boolean
}

type DropdownOptionUpdate = {
    id?: string
    value: string
    color?: ColorName | null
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
