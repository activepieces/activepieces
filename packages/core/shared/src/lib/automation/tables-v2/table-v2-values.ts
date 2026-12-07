import { isLengthWithinLimit, isNil, Result } from '@activepieces/core-utils'
import { isValid, parse } from 'date-fns'
import { z } from 'zod'
import { FieldType } from '../tables/field'
import { TableV2FieldOption, TableV2OptionRef } from './table-v2'

function toFieldValue({ type, options, value, typecast }: ToFieldValueParams): FieldValueResult {
    if (isNil(value)) {
        return { data: null, error: null }
    }
    switch (type) {
        case FieldType.TEXT:
            return toText({ value, typecast })
        case FieldType.NUMBER:
            return toNumber({ value, typecast })
        case FieldType.DATE:
            return toDate({ value, typecast, dateOnly: true })
        case FieldType.DATETIME:
            return toDate({ value, typecast, dateOnly: false })
        case FieldType.STATIC_DROPDOWN:
            return toOptionId({ value, options })
    }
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
    return isLengthWithinLimit({ value: text, limit: TABLE_V2_VALUE_LIMITS.maxTextLength }) ? { data: text, error: null } : { data: null, error: TableV2ValueErrorReason.TEXT_TOO_LONG }
}

function toNumber({ value, typecast }: { value: unknown, typecast: boolean }): FieldValueResult {
    if (value === '') {
        return { data: null, error: null }
    }
    if (typeof value === 'number') {
        return Number.isFinite(value) ? { data: String(value), error: null } : { data: null, error: TableV2ValueErrorReason.NUMBER_TOO_LARGE }
    }
    if (!typecast || typeof value !== 'string') {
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
    const isoText = typecast ? text.replace(' ', 'T') : text
    if (ISO_DATE.safeParse(isoText).success) {
        return { data: dateOnly ? isoText.slice(0, ISO_DAY_LENGTH) : new Date(ISO_LOCAL_TIME.test(isoText) ? `${isoText}Z` : isoText).toISOString(), error: null }
    }
    const parsed = typecast ? parseTypecastDate(text) : null
    if (isNil(parsed)) {
        return { data: null, error: TableV2ValueErrorReason.NOT_A_DATE }
    }
    return { data: dateOnly ? parsed.slice(0, ISO_DAY_LENGTH) : parsed, error: null }
}

function parseTypecastDate(text: string): string | null {
    for (const format of TYPECAST_DATE_FORMATS) {
        const date = parse(text, format, REFERENCE_DATE)
        if (isValid(date) && isYearWrittenInFull({ text, date })) {
            return toUtcCalendarDate(date)
        }
    }
    return null
}

function isYearWrittenInFull({ text, date }: { text: string, date: Date }): boolean {
    return date.getFullYear() >= 1 && text.includes(String(date.getFullYear()).padStart(4, '0'))
}

function toUtcCalendarDate(date: Date): string {
    const utcDate = new Date(0)
    utcDate.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
    return utcDate.toISOString()
}

function toOptionId({ value, options }: { value: unknown, options: FieldOptionRef[] }): FieldValueResult {
    if (value === '') {
        return { data: null, error: null }
    }
    const option = typeof value === 'string'
        ? findOptionByName({ options, name: value })
        : findOptionById({ options, value })
    return isNil(option) ? { data: null, error: TableV2ValueErrorReason.NOT_AN_OPTION } : { data: option.id, error: null }
}

function findOptionByName<T extends { value: string }>({ options, name }: { options: T[], name: string }): T | undefined {
    const text = name.trim()
    const key = optionNameKey(text)
    return options.find((candidate) => candidate.value === text) ?? options.find((candidate) => optionNameKey(candidate.value) === key)
}

function optionNameKey(name: string): string {
    return name.trim().toLowerCase()
}

function hasUniqueOptionNames(names: string[]): boolean {
    return new Set(names.map(optionNameKey)).size === names.length
}

function findOptionById({ options, value }: { options: FieldOptionRef[], value: unknown }): FieldOptionRef | undefined {
    const optionRef = TableV2OptionRef.safeParse(value)
    return optionRef.success ? options.find((candidate) => candidate.id === optionRef.data.id) : undefined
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
const TYPECAST_DATE_FORMATS = [
    'yyyy/MM/dd',
    'yyyy.MM.dd',
    'MM/dd/yyyy',
    'MM-dd-yyyy',
    'MM.dd.yyyy',
    'MMMM d, yyyy',
    'MMMM do, yyyy',
    'MMM d, yyyy',
    'EEE, MMM d, yyyy',
    'EEEE, MMMM d, yyyy',
    'MMMM d yyyy',
    'MMM d yyyy',
    'd MMMM yyyy',
    'd MMM yyyy',
    'dd-MMM-yyyy',
    'yyyy-MMM-dd',
]
const REFERENCE_DATE = new Date(0)

export const tableV2Values = {
    toFieldValue,
    findOptionByName,
    optionNameKey,
    hasUniqueOptionNames,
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
