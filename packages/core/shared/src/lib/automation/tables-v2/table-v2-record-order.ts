import { isNil } from '@activepieces/core-utils'
import { FieldType } from '../tables/field'
import { TableV2FieldResponse, TableV2Record, TableV2SortOrder } from './table-v2'
import { TableV2SortKey } from './table-v2-requests'

function moveEditedRecordsToSortedPlace({ loadedRecordsFromServer, editedRecordIds, sort, fields, nextPageStartsAfter }: MoveEditedRecordsToSortedPlaceParams): TableV2Record[] {
    const fieldById = new Map(fields.map((field) => [field.externalId, field]))
    const editedRecords = loadedRecordsFromServer.filter((record) => editedRecordIds.has(record.id))
    const otherRecords = loadedRecordsFromServer.filter((record) => !editedRecordIds.has(record.id))
    const editedRecordsOnLoadedPages = isNil(nextPageStartsAfter)
        ? editedRecords
        : editedRecords.filter((record) => compareRecords({ record, other: nextPageStartsAfter, sort, fieldById }) <= 0)
    return editedRecordsOnLoadedPages.reduce((placedRecords, editedRecord) => {
        const index = placedRecords.findIndex((other) => compareRecords({ record: editedRecord, other, sort, fieldById }) < 0)
        if (index === -1) {
            return [...placedRecords, editedRecord]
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
        const comparison = compareSortValues({
            value: toSortValue({ field, value: record.fields[field.externalId] }),
            other: toSortValue({ field, value: other.fields[field.externalId] }),
            order: sortKey.order,
        })
        if (comparison !== 0) {
            return comparison
        }
    }
    return 0
}

function compareSortValues({ value, other, order }: { value: SortValue, other: SortValue, order: TableV2SortOrder }): number {
    if (isNil(value) && isNil(other)) {
        return SAME_PLACE
    }
    if (isNil(value)) {
        return COMES_AFTER
    }
    if (isNil(other)) {
        return COMES_BEFORE
    }
    const ascending = compareNonEmptyValues({ value, other })
    return order === TableV2SortOrder.DESC ? -ascending : ascending
}

function compareNonEmptyValues({ value, other }: { value: string | number, other: string | number }): number {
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
const COMES_BEFORE = -1
const SAME_PLACE = 0
const COMES_AFTER = 1

type SortValue = string | number | null

type MoveEditedRecordsToSortedPlaceParams = {
    loadedRecordsFromServer: TableV2Record[]
    editedRecordIds: Set<string>
    sort: TableV2SortKey[]
    fields: TableV2FieldResponse[]
    nextPageStartsAfter: TableV2Record | null
}

type CompareRecordsParams = {
    record: TableV2Record
    other: TableV2Record
    sort: TableV2SortKey[]
    fieldById: Map<string, TableV2FieldResponse>
}

export const tableV2RecordOrder = {
    moveEditedRecordsToSortedPlace,
}
