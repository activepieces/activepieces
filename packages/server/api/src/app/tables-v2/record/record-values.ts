import { ActivepiecesError, ErrorCode, FieldType, isLengthWithinLimit, isNil, TABLE_V2_OPTION_LIMITS, TABLE_V2_VALUE_LIMITS, TableV2Field, TableV2FieldOption, TableV2Record, TableV2ValueErrorReason, tableV2Values } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { tableV2FieldService } from '../field/table-v2-field.service'
import { DataRow } from '../store/data-table-dml'

async function validateAndCast({ manager, fields, records, typecast }: ValidateAndCastParams): Promise<FieldValues[]> {
    if (manager.queryRunner?.isTransactionActive !== true) {
        throw new Error('recordValues.validateAndCast must run inside the write transaction, so added options roll back with a failed write')
    }
    const dropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds })
    if (!typecast) {
        return validateAndCastWithOptions({ fields, options, records, typecast })
    }
    const softDeletedOptionCountByFieldId = await tableV2FieldService.countSoftDeletedOptionsByFieldId({ manager, fieldIds: dropdownFieldIds })
    const missing = findMissingOptions({ fields, options, softDeletedOptionCountByFieldId, records })
    if (missing.length === 0) {
        return validateAndCastWithOptions({ fields, options, records, typecast })
    }
    for (const missingOptions of missing) {
        assertNewOptionsNotTooLong(missingOptions)
        assertOptionsCountDoesNotExceedLimit(missingOptions)
        await tableV2FieldService.addOptions({ manager, fieldId: missingOptions.field.id, values: missingOptions.values.map(({ value }) => value) })
    }
    const allOptions = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds })
    return validateAndCastWithOptions({ fields, options: allOptions, records, typecast })
}

function validateAndCastWithOptions({ fields, options, records, typecast }: ValidateAndCastWithOptionsParams): FieldValues[] {
    return records.map((record, recordIndex) => Object.fromEntries(
        fields
            .filter((field) => Object.hasOwn(record, field.externalId))
            .map((field) => {
                const value = record[field.externalId]
                const fieldOptions = options.filter((option) => option.fieldId === field.id)
                const result = tableV2Values.parseCellValueForDatabase({ type: field.type, options: fieldOptions, value, typecast })
                if (isNil(result.error)) {
                    return [field.id, result.data]
                }
                throw valueError({ field, value, reason: result.error, recordIndex })
            }),
    ))
}

function valueError({ field, value, reason, recordIndex }: ValueErrorParams): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.TABLES_VALIDATION,
        params: {
            message: `Record ${recordIndex}, Field "${field.name}": ${valueErrorMessage(reason)}`,
            fieldExternalId: field.externalId,
            value,
            reason,
            recordIndex,
        },
    })
}

function findMissingOptions({ fields, options, softDeletedOptionCountByFieldId, records }: FindMissingOptionsParams): MissingOptions[] {
    return fields
        .filter((field) => field.type === FieldType.STATIC_DROPDOWN)
        .map((field) => {
            const fieldOptions = options.filter((option) => option.fieldId === field.id)
            const known = new Set(fieldOptions.map((option) => tableV2Values.optionNameKey(option.value)))
            const firstByName = records.reduce((found, record, recordIndex) => {
                const value = record[field.externalId]
                const text = typeof value === 'string' ? value.trim() : ''
                const key = tableV2Values.optionNameKey(text)
                if (text.length === 0 || known.has(key) || found.has(key)) {
                    return found
                }
                return found.set(key, { value: text, recordIndex })
            }, new Map<string, { value: string, recordIndex: number }>())
            return { field, existingCount: fieldOptions.length + (softDeletedOptionCountByFieldId.get(field.id) ?? 0), values: [...firstByName.values()] }
        })
        .filter((missing) => missing.values.length > 0)
}

function assertNewOptionsNotTooLong({ field, values }: MissingOptions): void {
    const tooLong = values.find(({ value }) => !isLengthWithinLimit({ value, limit: TABLE_V2_OPTION_LIMITS.maxLength }))
    if (!isNil(tooLong)) {
        throw valueError({ field, value: tooLong.value, reason: TableV2ValueErrorReason.OPTION_TOO_LONG, recordIndex: tooLong.recordIndex })
    }
}

function assertOptionsCountDoesNotExceedLimit({ field, existingCount, values }: MissingOptions): void {
    const firstOverLimit = values[TABLE_V2_OPTION_LIMITS.maxPerField - existingCount]
    if (!isNil(firstOverLimit)) {
        throw valueError({ field, value: firstOverLimit.value, reason: TableV2ValueErrorReason.TOO_MANY_OPTIONS, recordIndex: firstOverLimit.recordIndex })
    }
}

function keyByExternalId({ rows, fields }: KeyByExternalIdParams): TableV2Record[] {
    return rows.map((row) => ({
        id: row.id,
        created: row.created,
        updated: row.updated,
        fields: Object.fromEntries(fields.map((field) => [field.externalId, row[field.id] ?? null])),
    }))
}

function valueErrorMessage(reason: TableV2ValueErrorReason): string {
    switch (reason) {
        case TableV2ValueErrorReason.NOT_TEXT:
            return 'the value must be text.'
        case TableV2ValueErrorReason.TEXT_TOO_LONG:
            return `the text is too long. A Text Field holds up to ${TABLE_V2_VALUE_LIMITS.maxTextLength.toLocaleString('en-US')} characters.`
        case TableV2ValueErrorReason.NOT_A_NUMBER:
            return 'the value must be a JSON number, such as 12.5. With typecast: true, number text such as "12.5" also works.'
        case TableV2ValueErrorReason.NUMBER_TOO_LARGE:
            return 'the number is too large. A Number holds values up to about 1.8e308.'
        case TableV2ValueErrorReason.NOT_A_DATE:
            return 'the date must be ISO 8601 text, such as 2026-03-04 or 2026-03-04T10:00:00Z. With typecast: true, other date text such as 03/04/2026 or Mar 4 2026 also works, read as UTC.'
        case TableV2ValueErrorReason.NOT_AN_OPTION:
            return 'the value is not one of the Field\'s options. Send typecast: true to add it as a new option.'
        case TableV2ValueErrorReason.OPTION_TOO_LONG:
            return `the new option is too long. An option holds up to ${TABLE_V2_OPTION_LIMITS.maxLength} characters.`
        case TableV2ValueErrorReason.TOO_MANY_OPTIONS:
            return `the Field already has the most options it can have (${TABLE_V2_OPTION_LIMITS.maxPerField.toLocaleString('en-US')}), so typecast cannot add a new one.`
    }
}

export const recordValues = {
    validateAndCast,
    validateAndCastWithOptions,
    keyByExternalId,
    valueErrorMessage,
}

type FieldValues = Record<string, string | null>

type ValidateAndCastParams = {
    manager: EntityManager
    fields: TableV2Field[]
    records: Record<string, unknown>[]
    typecast: boolean
}

type ValidateAndCastWithOptionsParams = {
    fields: TableV2Field[]
    options: TableV2FieldOption[]
    records: Record<string, unknown>[]
    typecast: boolean
}

type FindMissingOptionsParams = Omit<ValidateAndCastWithOptionsParams, 'typecast'> & {
    softDeletedOptionCountByFieldId: Map<string, number>
}

type MissingOptions = {
    field: TableV2Field
    existingCount: number
    values: { value: string, recordIndex: number }[]
}

type ValueErrorParams = {
    field: TableV2Field
    value: unknown
    reason: TableV2ValueErrorReason
    recordIndex: number
}

type KeyByExternalIdParams = {
    rows: DataRow[]
    fields: TableV2Field[]
}
