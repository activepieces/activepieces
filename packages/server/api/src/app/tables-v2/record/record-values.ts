import { ActivepiecesError, apId, ErrorCode, FieldType, isNil, TableV2Field, TableV2FieldOption } from '@activepieces/shared'
import { EntityManager, In } from 'typeorm'
import { z } from 'zod'
import { repoFactory } from '../../core/db/repo-factory'
import { TableV2FieldOptionEntity } from '../field/table-v2-field-option.entity'

const optionRepo = repoFactory(TableV2FieldOptionEntity)

async function validateAndCast({ manager, fields, records, typecast }: ValidateAndCastParams): Promise<ColumnValues[]> {
    if (manager.queryRunner?.isTransactionActive !== true) {
        throw new Error('recordValues.validateAndCast must run inside the write transaction, so added options roll back with a failed write')
    }
    const dropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    const options = await listOptions({ manager, fieldIds: dropdownFieldIds })
    if (!typecast) {
        return validateAndCastWithOptions({ fields, options, records, typecast })
    }
    const missing = findMissingOptions({ fields, options, records })
    if (missing.length === 0) {
        return validateAndCastWithOptions({ fields, options, records, typecast })
    }
    for (const { fieldId, values } of missing) {
        await addOptions({ manager, fieldId, values })
    }
    const allOptions = await listOptions({ manager, fieldIds: dropdownFieldIds })
    return validateAndCastWithOptions({ fields, options: allOptions, records, typecast })
}

function validateAndCastWithOptions({ fields, options, records, typecast }: ValidateAndCastWithOptionsParams): ColumnValues[] {
    return records.map((record, recordIndex) => Object.fromEntries(
        fields
            .filter((field) => Object.hasOwn(record, field.externalId))
            .map((field) => {
                const value = record[field.externalId]
                const result = toColumnValue({ field, options, value, typecast })
                if (result.ok) {
                    return [field.id, result.value]
                }
                throw new ActivepiecesError({
                    code: ErrorCode.TABLES_VALIDATION,
                    params: {
                        message: `Record ${recordIndex}, Field "${field.name}": ${reasonMessage(result.reason)}`,
                        fieldId: field.externalId,
                        value,
                        reason: result.reason,
                        recordIndex,
                    },
                })
            }),
    ))
}

function findMissingOptions({ fields, options, records }: FindMissingOptionsParams): MissingOptions[] {
    return fields
        .filter((field) => field.type === FieldType.STATIC_DROPDOWN)
        .map((field) => {
            const known = new Set(options.filter((option) => option.fieldId === field.id).map((option) => option.value))
            const values = records
                .map((record) => record[field.externalId])
                .filter((value): value is string => typeof value === 'string')
                .map((value) => value.trim())
                .filter((value) => value.length > 0 && !known.has(value))
            return { fieldId: field.id, values: [...new Set(values)] }
        })
        .filter((missing) => missing.values.length > 0)
}

function toColumnValue({ field, options, value, typecast }: ToColumnValueParams): ColumnValueResult {
    if (isNil(value)) {
        return { ok: true, value: null }
    }
    switch (field.type) {
        case FieldType.TEXT:
            return typeof value === 'string' ? { ok: true, value } : { ok: false, reason: TableV2ValueErrorReason.NOT_TEXT }
        case FieldType.NUMBER:
            return toNumber(value)
        case FieldType.DATE:
        case FieldType.DATETIME:
            return toDate({ value, typecast })
        case FieldType.STATIC_DROPDOWN:
            return toOptionId({ value, options: options.filter((option) => option.fieldId === field.id) })
    }
}

function toNumber(value: unknown): ColumnValueResult {
    if (value === '') {
        return { ok: true, value: null }
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? { ok: true, value: String(value) } : { ok: false, reason: TableV2ValueErrorReason.NUMBER_TOO_LONG }
    }
    if (typeof value !== 'string') {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_NUMBER }
    }
    const text = value.trim()
    if (!NUMBER_PATTERN.test(text)) {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_NUMBER }
    }
    if (!Number.isFinite(Number(text)) || (text.length > MAX_SIGNIFICANT_DIGITS && significantDigits(text) > MAX_SIGNIFICANT_DIGITS)) {
        return { ok: false, reason: TableV2ValueErrorReason.NUMBER_TOO_LONG }
    }
    return { ok: true, value: text }
}

function significantDigits(text: string): number {
    const mantissa = text.replace(/^[+-]/, '').split(/[eE]/)[0].replace('.', '')
    return mantissa.replace(/^0+/, '').replace(/0+$/, '').length
}

function toDate({ value, typecast }: { value: unknown, typecast: boolean }): ColumnValueResult {
    if (value === '') {
        return { ok: true, value: null }
    }
    if (typeof value !== 'string') {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_DATE }
    }
    const text = value.trim()
    if (SPECIAL_DATE_WORD.test(text) || YEAR_ZERO.test(text)) {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_DATE }
    }
    if (typecast || ISO_DATE.safeParse(text).success) {
        return { ok: true, value: text }
    }
    return { ok: false, reason: TableV2ValueErrorReason.NOT_A_DATE }
}

function toOptionId({ value, options }: { value: unknown, options: TableV2FieldOption[] }): ColumnValueResult {
    if (value === '') {
        return { ok: true, value: null }
    }
    const option = typeof value === 'string'
        ? options.find((candidate) => candidate.value === value.trim())
        : options.find((candidate) => isOptionIdRef(value) && candidate.id === value.id)
    return isNil(option) ? { ok: false, reason: TableV2ValueErrorReason.NOT_AN_OPTION } : { ok: true, value: option.id }
}

function isOptionIdRef(value: unknown): value is { id: string } {
    return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
}

async function listOptions({ manager, fieldIds }: { manager: EntityManager, fieldIds: string[] }): Promise<TableV2FieldOption[]> {
    if (fieldIds.length === 0) {
        return []
    }
    return optionRepo(manager).find({ where: { fieldId: In(fieldIds) } })
}

async function addOptions({ manager, fieldId, values }: { manager: EntityManager, fieldId: string, values: string[] }): Promise<void> {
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
}

function reasonMessage(reason: TableV2ValueErrorReason): string {
    switch (reason) {
        case TableV2ValueErrorReason.NOT_TEXT:
            return 'the value must be text.'
        case TableV2ValueErrorReason.NOT_A_NUMBER:
            return 'the value must be a number.'
        case TableV2ValueErrorReason.NUMBER_TOO_LONG:
            return `the number is too large or has more than ${MAX_SIGNIFICANT_DIGITS} significant digits. Send it as a JSON number, or round it.`
        case TableV2ValueErrorReason.NOT_A_DATE:
            return 'the date must be ISO 8601 text, such as 2026-03-04 or 2026-03-04T10:00:00Z. Send typecast: true for other formats.'
        case TableV2ValueErrorReason.NOT_AN_OPTION:
            return 'the value is not one of the Field\'s options. Send typecast: true to add it as a new option.'
    }
}

const NUMBER_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/
const ISO_DATE = z.union([
    z.iso.date(),
    z.iso.datetime({ offset: true, local: true }),
    z.iso.datetime({ offset: true, local: true, precision: -1 }),
])
const SPECIAL_DATE_WORD = /\b(epoch|infinity|now|today|tomorrow|yesterday|allballs)\b/i
const YEAR_ZERO = /^0000-/
const MAX_SIGNIFICANT_DIGITS = 15

export const recordValues = {
    validateAndCast,
    validateAndCastWithOptions,
}

export enum TableV2ValueErrorReason {
    NOT_TEXT = 'NOT_TEXT',
    NOT_A_NUMBER = 'NOT_A_NUMBER',
    NUMBER_TOO_LONG = 'NUMBER_TOO_LONG',
    NOT_A_DATE = 'NOT_A_DATE',
    NOT_AN_OPTION = 'NOT_AN_OPTION',
}

export type ColumnValues = Record<string, string | null>

type ColumnValueResult = { ok: true, value: string | null } | { ok: false, reason: TableV2ValueErrorReason }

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

type FindMissingOptionsParams = Omit<ValidateAndCastWithOptionsParams, 'typecast'>

type ToColumnValueParams = {
    field: TableV2Field
    options: TableV2FieldOption[]
    value: unknown
    typecast: boolean
}

type MissingOptions = {
    fieldId: string
    values: string[]
}
