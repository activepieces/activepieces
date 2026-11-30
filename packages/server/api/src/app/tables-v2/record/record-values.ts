import { ActivepiecesError, ErrorCode, FieldType, isNil, TABLE_V2_OPTION_LIMITS, TableV2Field, TableV2FieldOption, TableV2Record } from '@activepieces/shared'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { EntityManager } from 'typeorm'
import { z } from 'zod'
import { tableV2FieldService } from '../field/table-v2-field.service'
import { DataRow } from '../store/data-table-dml'

dayjs.extend(utc)

async function validateAndCast({ manager, fields, records, typecast }: ValidateAndCastParams): Promise<ColumnValues[]> {
    if (manager.queryRunner?.isTransactionActive !== true) {
        throw new Error('recordValues.validateAndCast must run inside the write transaction, so added options roll back with a failed write')
    }
    const dropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    const options = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds })
    if (!typecast) {
        return validateAndCastWithOptions({ fields, options, records, typecast })
    }
    const missing = findMissingOptions({ fields, options, records })
    if (missing.length === 0) {
        return validateAndCastWithOptions({ fields, options, records, typecast })
    }
    for (const missingOptions of missing) {
        assertOptionsFit(missingOptions)
        await tableV2FieldService.addOptions({ manager, fieldId: missingOptions.field.id, values: missingOptions.values.map(({ value }) => value) })
    }
    const allOptions = await tableV2FieldService.listOptions({ manager, fieldIds: dropdownFieldIds })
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
                throw valueError({ field, value, reason: result.reason, recordIndex })
            }),
    ))
}

function valueError({ field, value, reason, recordIndex }: ValueErrorParams): ActivepiecesError {
    return new ActivepiecesError({
        code: ErrorCode.TABLES_VALIDATION,
        params: {
            message: `Record ${recordIndex}, Field "${field.name}": ${reasonMessage(reason)}`,
            fieldId: field.externalId,
            value,
            reason,
            recordIndex,
        },
    })
}

function findMissingOptions({ fields, options, records }: FindMissingOptionsParams): MissingOptions[] {
    return fields
        .filter((field) => field.type === FieldType.STATIC_DROPDOWN)
        .map((field) => {
            const fieldOptions = options.filter((option) => option.fieldId === field.id)
            const known = new Set(fieldOptions.map((option) => option.value))
            const firstRecordIndex = new Map<string, number>()
            records.forEach((record, recordIndex) => {
                const value = record[field.externalId]
                const text = typeof value === 'string' ? value.trim() : ''
                if (text.length > 0 && !known.has(text) && !firstRecordIndex.has(text)) {
                    firstRecordIndex.set(text, recordIndex)
                }
            })
            const values = [...firstRecordIndex].map(([value, recordIndex]) => ({ value, recordIndex }))
            return { field, existingCount: fieldOptions.length, values }
        })
        .filter((missing) => missing.values.length > 0)
}

function assertOptionsFit({ field, existingCount, values }: MissingOptions): void {
    const tooLong = values.find(({ value }) => !fitsLength({ text: value, max: TABLE_V2_OPTION_LIMITS.maxLength }))
    if (!isNil(tooLong)) {
        throw valueError({ field, value: tooLong.value, reason: TableV2ValueErrorReason.OPTION_TOO_LONG, recordIndex: tooLong.recordIndex })
    }
    const firstOverLimit = values[TABLE_V2_OPTION_LIMITS.maxPerField - existingCount]
    if (!isNil(firstOverLimit)) {
        throw valueError({ field, value: firstOverLimit.value, reason: TableV2ValueErrorReason.TOO_MANY_OPTIONS, recordIndex: firstOverLimit.recordIndex })
    }
}

function toColumnValue({ field, options, value, typecast }: ToColumnValueParams): ColumnValueResult {
    if (isNil(value)) {
        return { ok: true, value: null }
    }
    switch (field.type) {
        case FieldType.TEXT:
            return toText({ value, typecast })
        case FieldType.NUMBER:
            return toNumber(value)
        case FieldType.DATE:
            return toDate({ value, typecast, dateOnly: true })
        case FieldType.DATETIME:
            return toDate({ value, typecast, dateOnly: false })
        case FieldType.STATIC_DROPDOWN:
            return toOptionId({ value, options: options.filter((option) => option.fieldId === field.id) })
    }
}

function toText({ value, typecast }: { value: unknown, typecast: boolean }): ColumnValueResult {
    if (typeof value === 'string') {
        return withinTextLimit(value)
    }
    if (typecast && (typeof value === 'number' || typeof value === 'boolean')) {
        return { ok: true, value: String(value) }
    }
    return { ok: false, reason: TableV2ValueErrorReason.NOT_TEXT }
}

function withinTextLimit(text: string): ColumnValueResult {
    return fitsLength({ text, max: MAX_TEXT_LENGTH }) ? { ok: true, value: text } : { ok: false, reason: TableV2ValueErrorReason.TEXT_TOO_LONG }
}

function fitsLength({ text, max }: { text: string, max: number }): boolean {
    return text.length <= max || [...text].length <= max
}

function toNumber(value: unknown): ColumnValueResult {
    if (value === '') {
        return { ok: true, value: null }
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? { ok: true, value: String(value) } : { ok: false, reason: TableV2ValueErrorReason.NUMBER_TOO_LARGE }
    }
    if (typeof value !== 'string') {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_NUMBER }
    }
    const text = value.trim()
    if (!NUMBER_PATTERN.test(text)) {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_NUMBER }
    }
    const number = Number(text)
    if (!Number.isFinite(number)) {
        return { ok: false, reason: TableV2ValueErrorReason.NUMBER_TOO_LARGE }
    }
    return { ok: true, value: String(number) }
}

function toDate({ value, typecast, dateOnly }: ToDateParams): ColumnValueResult {
    if (value === '') {
        return { ok: true, value: null }
    }
    if (typeof value !== 'string' || YEAR_ZERO.test(value.trim())) {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_DATE }
    }
    const text = value.trim()
    if (ISO_DATE.safeParse(text).success) {
        return { ok: true, value: dateOnly ? text.slice(0, ISO_DAY_LENGTH) : new Date(ISO_LOCAL_TIME.test(text) ? `${text}Z` : text).toISOString() }
    }
    const parsed = typecast ? parseTypecastDate(text) : null
    if (isNil(parsed)) {
        return { ok: false, reason: TableV2ValueErrorReason.NOT_A_DATE }
    }
    return { ok: true, value: dateOnly ? parsed.slice(0, ISO_DAY_LENGTH) : parsed }
}

function parseTypecastDate(text: string): string | null {
    const date = dayjs.utc(text)
    return date.isValid() ? date.toISOString() : null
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

function toRecords({ rows, fields, options }: ToRecordsParams): TableV2Record[] {
    const optionValues = new Map(options.map((option) => [option.id, option.value]))
    return rows.map((row) => ({
        id: row.id,
        created: toIsoDate(row.created),
        updated: toIsoDate(row.updated),
        fields: Object.fromEntries(fields.map((field) => [field.externalId, toReadValue({ field, value: row[field.id], optionValues })])),
    }))
}

function toReadValue({ field, value, optionValues }: ToReadValueParams): unknown {
    if (isNil(value)) {
        return null
    }
    switch (field.type) {
        case FieldType.TEXT:
            return value
        case FieldType.NUMBER:
            return Number(value)
        case FieldType.DATE:
            return toIsoDay(value)
        case FieldType.DATETIME:
            return toIsoDate(value)
        case FieldType.STATIC_DROPDOWN:
            return optionValues.get(String(value)) ?? null
    }
}

function toIsoDate(value: unknown): string {
    return (value instanceof Date ? value : new Date(String(value))).toISOString()
}

function toIsoDay(value: unknown): string {
    return value instanceof Date ? value.toISOString().slice(0, ISO_DAY_LENGTH) : String(value).slice(0, ISO_DAY_LENGTH)
}

function reasonMessage(reason: TableV2ValueErrorReason): string {
    switch (reason) {
        case TableV2ValueErrorReason.NOT_TEXT:
            return 'the value must be text.'
        case TableV2ValueErrorReason.TEXT_TOO_LONG:
            return `the text is too long. A Text Field holds up to ${MAX_TEXT_LENGTH.toLocaleString('en-US')} characters.`
        case TableV2ValueErrorReason.NOT_A_NUMBER:
            return 'the value must be a number.'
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

const MAX_TEXT_LENGTH = 10_000
const NUMBER_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/
const ISO_DATE = z.union([
    z.iso.date(),
    z.iso.datetime({ offset: true, local: true }),
    z.iso.datetime({ offset: true, local: true, precision: -1 }),
])
const ISO_LOCAL_TIME = /T[\d:.]+$/
const YEAR_ZERO = /^0000-/
const ISO_DAY_LENGTH = 'YYYY-MM-DD'.length

export const recordValues = {
    validateAndCast,
    validateAndCastWithOptions,
    toRecords,
}

export enum TableV2ValueErrorReason {
    NOT_TEXT = 'NOT_TEXT',
    TEXT_TOO_LONG = 'TEXT_TOO_LONG',
    NOT_A_NUMBER = 'NOT_A_NUMBER',
    NUMBER_TOO_LARGE = 'NUMBER_TOO_LARGE',
    NOT_A_DATE = 'NOT_A_DATE',
    NOT_AN_OPTION = 'NOT_AN_OPTION',
    OPTION_TOO_LONG = 'OPTION_TOO_LONG',
    TOO_MANY_OPTIONS = 'TOO_MANY_OPTIONS',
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

type ToDateParams = {
    value: unknown
    typecast: boolean
    dateOnly: boolean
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

type ToRecordsParams = {
    rows: DataRow[]
    fields: TableV2Field[]
    options: TableV2FieldOption[]
}

type ToReadValueParams = {
    field: TableV2Field
    value: unknown
    optionValues: Map<string, string>
}
