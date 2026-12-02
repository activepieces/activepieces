import { isNil } from '@activepieces/core-utils'
import { FieldType } from '../tables/field'
import { TableV2FieldResponse, TableV2Record, TableV2SortOrder } from './table-v2'
import { TableV2SortKey } from './table-v2-requests'

function moveEditedRecords({ records, editedRecordIds, sort, fields, hasMoreRecords }: MoveEditedRecordsParams): TableV2Record[] {
    const fieldById = new Map(fields.map((field) => [field.externalId, field]))
    const comesBefore = (record: TableV2Record, other: TableV2Record): boolean => compareRecords({ record, other, sort, fieldById }) < 0
    const editedRecords = records.filter((record) => editedRecordIds.has(record.id))
    const otherRecords = records.filter((record) => !editedRecordIds.has(record.id))
    return editedRecords.reduce((placedRecords, editedRecord) => {
        const index = placedRecords.findIndex((other) => comesBefore(editedRecord, other))
        if (index === -1) {
            return hasMoreRecords ? placedRecords : [...placedRecords, editedRecord]
        }
        return [...placedRecords.slice(0, index), editedRecord, ...placedRecords.slice(index)]
    }, otherRecords)
}

function compareRecords({ record, other, sort, fieldById }: CompareRecordsParams): number {
    for (const sortKey of sort) {
        const field = fieldById.get(sortKey.fieldExternalId)
        if (isNil(field)) {
            continue
        }
        const ascending = compareSortValues({
            value: toSortValue({ field, value: record.fields[field.externalId] }),
            other: toSortValue({ field, value: other.fields[field.externalId] }),
        })
        if (ascending !== 0) {
            return sortKey.order === TableV2SortOrder.DESC ? -ascending : ascending
        }
    }
    return 0
}

function compareSortValues({ value, other }: { value: SortValue, other: SortValue }): number {
    if (isNil(value) || isNil(other)) {
        return Number(!isNil(value)) - Number(!isNil(other))
    }
    if (typeof value === 'string' && typeof other === 'string') {
        return TEXT_COLLATOR.compare(value, other)
    }
    return Number(value) - Number(other)
}

function toSortValue({ field, value }: { field: TableV2FieldResponse, value: unknown }): SortValue {
    if (isNil(value) || value === '') {
        return null
    }
    switch (field.type) {
        case FieldType.TEXT:
            return String(value)
        case FieldType.NUMBER: {
            const number = Number(value)
            return Number.isFinite(number) ? number : null
        }
        case FieldType.DATE:
        case FieldType.DATETIME: {
            const time = Date.parse(String(value))
            return Number.isNaN(time) ? null : time
        }
        case FieldType.STATIC_DROPDOWN: {
            const position = field.options.findIndex((option) => option.value === value)
            return position === -1 ? null : position
        }
    }
}

const TEXT_COLLATOR = new Intl.Collator('en-US', { numeric: true })

type SortValue = string | number | null

type MoveEditedRecordsParams = {
    records: TableV2Record[]
    editedRecordIds: Set<string>
    sort: TableV2SortKey[]
    fields: TableV2FieldResponse[]
    hasMoreRecords: boolean
}

type CompareRecordsParams = {
    record: TableV2Record
    other: TableV2Record
    sort: TableV2SortKey[]
    fieldById: Map<string, TableV2FieldResponse>
}

export const tableV2RecordOrder = {
    moveEditedRecords,
}
