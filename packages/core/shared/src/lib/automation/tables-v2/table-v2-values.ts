import { isNil, Result } from '@activepieces/core-utils'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import { z } from 'zod'
import { FieldType } from '../tables/field'
import { TableV2FieldOption } from './table-v2'

dayjs.extend(utc)

function toFieldValue({ type, options, value, typecast }: ToFieldValueParams): FieldValueResult {
    if (isNil(value)) {
        return { data: null, error: null }
    }
    switch (type) {
        case FieldType.TEXT:
            return toText({ value, typecast })
        case FieldType.NUMBER:
            return toNumber(value)
        case FieldType.DATE:
            return toDate({ value, typecast, dateOnly: true })
        case FieldType.DATETIME:
            return toDate({ value, typecast, dateOnly: false })
        case FieldType.STATIC_DROPDOWN:
            return toOptionId({ value, options })
    }
}

function fitsLength({ text, max }: { text: string, max: number }): boolean {
    return text.length <= max || [...text].length <= max
}

function toText({ value, typecast }: { value: unknown, typecast: boolean }): FieldValueResult {
    if (typeof value === 'string') {
        return withinTextLimit(value)
    }
    if (typecast && (typeof value === 'number' || typeof value === 'boolean')) {
        return { data: String(value), error: null }
    }
    return { data: null, error: TableV2ValueErrorReason.NOT_TEXT }
}

function withinTextLimit(text: string): FieldValueResult {
    return fitsLength({ text, max: TABLE_V2_VALUE_LIMITS.maxTextLength }) ? { data: text, error: null } : { data: null, error: TableV2ValueErrorReason.TEXT_TOO_LONG }
}

function toNumber(value: unknown): FieldValueResult {
    if (value === '') {
        return { data: null, error: null }
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? { data: String(value), error: null } : { data: null, error: TableV2ValueErrorReason.NUMBER_TOO_LARGE }
    }
    if (typeof value !== 'string') {
        return { data: null, error: TableV2ValueErrorReason.NOT_A_NUMBER }
    }
    const text = value.trim()
    if (!NUMBER_PATTERN.test(text)) {
        return { data: null, error: TableV2ValueErrorReason.NOT_A_NUMBER }
    }
    const number = Number(text)
    if (!Number.isFinite(number)) {
        return { data: null, error: TableV2ValueErrorReason.NUMBER_TOO_LARGE }
    }
    return { data: String(number), error: null }
}

function toDate({ value, typecast, dateOnly }: ToDateParams): FieldValueResult {
    if (value === '') {
        return { data: null, error: null }
    }
    if (typeof value !== 'string' || YEAR_ZERO.test(value.trim())) {
        return { data: null, error: TableV2ValueErrorReason.NOT_A_DATE }
    }
    const text = value.trim()
    if (ISO_DATE.safeParse(text).success) {
        return { data: dateOnly ? text.slice(0, ISO_DAY_LENGTH) : new Date(ISO_LOCAL_TIME.test(text) ? `${text}Z` : text).toISOString(), error: null }
    }
    const parsed = typecast ? parseTypecastDate(text) : null
    if (isNil(parsed)) {
        return { data: null, error: TableV2ValueErrorReason.NOT_A_DATE }
    }
    return { data: dateOnly ? parsed.slice(0, ISO_DAY_LENGTH) : parsed, error: null }
}

function parseTypecastDate(text: string): string | null {
    const date = dayjs.utc(text)
    return date.isValid() ? date.toISOString() : null
}

function toOptionId({ value, options }: { value: unknown, options: FieldOptionRef[] }): FieldValueResult {
    if (value === '') {
        return { data: null, error: null }
    }
    const option = typeof value === 'string'
        ? options.find((candidate) => candidate.value === value.trim())
        : options.find((candidate) => isOptionIdRef(value) && candidate.id === value.id)
    return isNil(option) ? { data: null, error: TableV2ValueErrorReason.NOT_AN_OPTION } : { data: option.id, error: null }
}

function isOptionIdRef(value: unknown): value is { id: string } {
    return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
}

const NUMBER_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/
const ISO_DATE = z.union([
    z.iso.date(),
    z.iso.datetime({ offset: true, local: true }),
    z.iso.datetime({ offset: true, local: true, precision: -1 }),
])
const ISO_LOCAL_TIME = /T[\d:.]+$/
const YEAR_ZERO = /^0000-/
const ISO_DAY_LENGTH = 'YYYY-MM-DD'.length

export const tableV2Values = {
    toFieldValue,
    fitsLength,
}

export const TABLE_V2_VALUE_LIMITS = {
    maxTextLength: 10_000,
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

type FieldValueResult = Result<string | null, TableV2ValueErrorReason>

type FieldOptionRef = Pick<TableV2FieldOption, 'id' | 'value'>

type ToFieldValueParams = {
    type: FieldType
    options: FieldOptionRef[]
    value: unknown
    typecast: boolean
}

type ToDateParams = {
    value: unknown
    typecast: boolean
    dateOnly: boolean
}
