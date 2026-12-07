import { FieldType, isNil, unique } from '@activepieces/shared'
import { EntityManager, ObjectLiteral, SelectQueryBuilder } from 'typeorm'
import { TableV2Entity } from '../table/table-v2.entity'
import { dataTableCursor } from './data-table-cursor'
import { dataTableDdl } from './data-table-ddl'
import { DataField, DataFilterGroup, dataTableFilter } from './data-table-filter'
import { CursorStartAfterValues, DataPagePosition, DataSortKey, dataTableOrder, PageDirection } from './data-table-order'
import { sqlNames } from './sql-names'

async function increaseRecordCount({ manager, tableId, count, limit }: IncreaseRecordCountParams): Promise<boolean> {
    await setLockTimeout({ manager, timeout: COUNTER_LOCK_TIMEOUT })
    const increased: unknown[] = await manager.query(
        `WITH increased AS (
            UPDATE "table_v2" SET "recordCount" = "recordCount" + $2
            WHERE "id" = $1 AND (CAST($3 AS int) IS NULL OR "recordCount" + $2 <= $3)
            RETURNING "id"
        ) SELECT "id" FROM increased`,
        [tableId, count, limit],
    )
    return increased.length === 1
}

async function decreaseRecordCount({ manager, tableId, count }: DecreaseRecordCountParams): Promise<void> {
    await setLockTimeout({ manager, timeout: COUNTER_LOCK_TIMEOUT })
    await manager.query('UPDATE "table_v2" SET "recordCount" = GREATEST("recordCount" - $2, 0) WHERE "id" = $1', [tableId, count])
}

async function insertRows({ manager, tableId, fieldIds, returnFields, rows }: InsertRowsParams): Promise<DataRow[]> {
    const insertQuery = manager.createQueryBuilder()
        .insert()
        .into(sqlNames.dataTablePath(tableId), [ID_COLUMN, ...fieldIds.map((fieldId) => sqlNames.fieldName(fieldId))])
        .values(rows.map((row) => ({
            [ID_COLUMN]: row.id,
            ...Object.fromEntries(fieldIds.map((fieldId) => [sqlNames.fieldName(fieldId), row.values[fieldId] ?? null])),
        })))
        .returning('*')
    return selectRows({ manager, source: INSERTED_ROWS, fields: returnFields })
        .addCommonTableExpression(insertQuery, INSERTED_ROWS)
        .getRawMany<DataRow>()
}

async function getRow({ manager, tableId, fields, recordId }: GetRowParams): Promise<DataRow | null> {
    const row = await selectRows({ manager, source: sqlNames.dataTablePath(tableId), fields })
        .where(`${ROW}."id" = :recordId`, { recordId })
        .getRawOne<DataRow>()
    return row ?? null
}

async function listRows({ manager, tableId, fields, returnFields, filters, sort, position, limit }: ListRowsParams): Promise<DataPageRow[]> {
    const orderByExpressions = dataTableOrder.buildOrderByExpressions({ sort, pageDirection: position?.pageDirection ?? PageDirection.NEXT })
    const where = dataTableFilter.toWhere({ filters, fields })
    const condition = isNil(position)
        ? where
        : dataTableFilter.and([where, dataTableCursor.buildCursorCondition({ sort, orderByExpressions, startAfterValues: position.startAfterValues })])
    const sortedDropdownFieldIds = sort.filter((key) => key.type === FieldType.STATIC_DROPDOWN).map((key) => key.fieldId)
    const sortedPageQuery = addDropdownOptionJoins({
        query: manager.createQueryBuilder().select(`${ROW}.*`).from(sqlNames.dataTablePath(tableId), ROW),
        fieldIds: sortedDropdownFieldIds,
    })
        .where(condition.sql, condition.parameters)
        .limit(limit)
    const pageResponseQuery = selectRows({ manager, source: PAGE_ROWS, fields: returnFields, sortedDropdownFieldIds })
        .addCommonTableExpression(sortedPageQuery, PAGE_ROWS)
    for (const { sql, alias } of orderByExpressions) {
        pageResponseQuery.addSelect(`CAST(${sql} AS text)`, alias)
    }
    for (const { sql, order, emptyValues } of orderByExpressions) {
        sortedPageQuery.addOrderBy(sql, order, emptyValues)
        pageResponseQuery.addOrderBy(sql, order, emptyValues)
    }
    const rows = await pageResponseQuery.getRawMany<DataRow>()
    return rows.map((row) => ({ row, cursorStartAfterValues: dataTableCursor.readCursorStartAfterValues({ row, sort }) }))
}

async function updateRows({ manager, tableId, fields, rows }: UpdateRowsParams): Promise<DataRow[]> {
    const writtenFields = fields.filter((field) => rows.some((row) => Object.hasOwn(row.values, field.id)))
    if (writtenFields.length === 0) {
        return []
    }
    const fieldIdParameterNames = writtenFields.map((_, index) => `f${index}`)
    const setExpressions = writtenFields.map((field, index) => createSqlForColumnInSetClause({ field, fieldIdParameterName: fieldIdParameterNames[index] }))
    const currentColumnValues = writtenFields.map((field) => `${UPDATE_TARGET}.${sqlNames.field(field.id)}`)
    const columnAssignments = writtenFields.map((field, index) => `${sqlNames.field(field.id)} = ${setExpressions[index]}`).join(', ')
    const currentColumnValuesTuple = currentColumnValues.join(', ')
    const setExpressionsTuple = setExpressions.join(', ')
    const updateSql = `UPDATE ${sqlNames.dataTable(tableId)} AS ${UPDATE_TARGET}
        SET ${columnAssignments}, "updated" = now()
        FROM jsonb_array_elements(CAST(:rows AS jsonb)) AS ${UPDATE_INPUT}(${UPDATE_INPUT_RECORD})
        WHERE ${UPDATE_TARGET}."id" = ${UPDATE_INPUT}.${UPDATE_INPUT_RECORD} ->> 'id'
          AND (${currentColumnValuesTuple}, NULL) IS DISTINCT FROM (${setExpressionsTuple}, NULL)
        RETURNING ${UPDATE_TARGET}.*`
    return selectRows({ manager, source: CHANGED_ROWS, fields })
        .addCommonTableExpression(updateSql, CHANGED_ROWS)
        .setParameters({
            rows: JSON.stringify(rows),
            ...Object.fromEntries(writtenFields.map((field, index) => [fieldIdParameterNames[index], field.id])),
        })
        .getRawMany<DataRow>()
}

async function getRows({ manager, tableId, fields, recordIds }: GetRowsParams): Promise<DataRow[]> {
    if (recordIds.length === 0) {
        return []
    }
    return selectRows({ manager, source: sqlNames.dataTablePath(tableId), fields })
        .where(`${ROW}."id" = ANY(CAST(:recordIds AS varchar[]))`, { recordIds })
        .getRawMany<DataRow>()
}

async function deleteRows({ manager, tableId, fields, recordIds }: DeleteRowsParams): Promise<DataRow[]> {
    const deleteQuery = manager.createQueryBuilder()
        .delete()
        .from(sqlNames.dataTablePath(tableId))
        .where('"id" = ANY(CAST(:recordIds AS varchar[]))', { recordIds })
        .returning('*')
    return selectRows({ manager, source: DELETED_ROWS, fields })
        .addCommonTableExpression(deleteQuery, DELETED_ROWS)
        .getRawMany<DataRow>()
}

async function clearRows({ manager, tableId }: DataTableParams): Promise<number> {
    await setLockTimeout({ manager, timeout: TRUNCATE_LOCK_TIMEOUT })
    const recordCount = await lockRecordCount({ manager, tableId })
    await manager.query(`TRUNCATE ${sqlNames.dataTable(tableId)}`)
    await manager.query('UPDATE "table_v2" SET "recordCount" = 0 WHERE "id" = $1', [tableId])
    return recordCount ?? 0
}

async function recountRecords({ manager, tableId }: DataTableParams): Promise<RecountResult | null> {
    await setLockTimeout({ manager, timeout: RECOUNT_LOCK_TIMEOUT })
    const before = await lockRecordCount({ manager, tableId })
    if (isNil(before)) {
        return null
    }
    const after = await countRows({ manager, tableId })
    if (before !== after) {
        await manager.query('UPDATE "table_v2" SET "recordCount" = $2 WHERE "id" = $1', [tableId, after])
    }
    return { before, after }
}

async function setLockTimeout({ manager, timeout }: { manager: EntityManager, timeout: string }): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${timeout}'`)
}

async function lockRecordCount({ manager, tableId }: DataTableParams): Promise<number | null> {
    const counter = await manager.createQueryBuilder()
        .select('counter.recordCount', 'recordCount')
        .from(TableV2Entity, 'counter')
        .where('counter.id = :tableId', { tableId })
        .setLock('pessimistic_write')
        .getRawOne<{ recordCount: number }>()
    return counter?.recordCount ?? null
}

async function countRows({ manager, tableId, fields = [], filters }: CountRowsParams): Promise<number> {
    const where = dataTableFilter.toWhere({ filters, fields })
    const counted = await manager.createQueryBuilder()
        .select('CAST(count(*) AS int)', 'count')
        .from(sqlNames.dataTablePath(tableId), ROW)
        .where(where.sql, where.parameters)
        .getRawOne<{ count: number }>()
    return counted?.count ?? 0
}

function selectRows({ manager, source, fields, sortedDropdownFieldIds = [] }: SelectRowsParams): SelectQueryBuilder<ObjectLiteral> {
    const returnedDropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    const query = manager.createQueryBuilder()
        .select(`${ROW}."id"`, 'id')
        .addSelect(`${ROW}."created"`, 'created')
        .addSelect(`${ROW}."updated"`, 'updated')
        .from(source, ROW)
    for (const field of fields) {
        query.addSelect(fieldSelect(field), field.id)
    }
    return addDropdownOptionJoins({ query, fieldIds: unique([...returnedDropdownFieldIds, ...sortedDropdownFieldIds]) })
}

function addDropdownOptionJoins({ query, fieldIds }: AddDropdownOptionJoinsParams): SelectQueryBuilder<ObjectLiteral> {
    return fieldIds.reduce((joinedQuery, fieldId) => {
        const joinFieldParameter = `${sqlNames.optionJoinAliasName(fieldId)}_field`
        return joinedQuery.leftJoin(
            sqlNames.OPTION_TABLE,
            sqlNames.optionJoinAliasName(fieldId),
            `${sqlNames.optionJoinAlias(fieldId)}."id" = ${ROW}.${sqlNames.field(fieldId)} AND ${sqlNames.optionJoinAlias(fieldId)}."fieldId" = :${joinFieldParameter} AND ${sqlNames.optionJoinAlias(fieldId)}."deleted" IS NULL`,
            { [joinFieldParameter]: fieldId },
        )
    }, query)
}

function createSqlForColumnInSetClause({ field, fieldIdParameterName }: { field: DataField, fieldIdParameterName: string }): string {
    const inputValues = `(${UPDATE_INPUT}.${UPDATE_INPUT_RECORD} -> 'values')`
    return `CASE WHEN ${inputValues} ? :${fieldIdParameterName}
        THEN CAST(${inputValues} ->> :${fieldIdParameterName} AS ${dataTableDdl.sqlTypeOf(field.type)})
        ELSE ${UPDATE_TARGET}.${sqlNames.field(field.id)} END`
}

function fieldSelect(field: DataField): string {
    const fieldSql = `${ROW}.${sqlNames.field(field.id)}`
    switch (field.type) {
        case FieldType.STATIC_DROPDOWN:
            return `${sqlNames.optionJoinAlias(field.id)}."value"`
        case FieldType.DATE:
            return `to_char(${fieldSql}, 'YYYY-MM-DD')`
        case FieldType.TEXT:
        case FieldType.NUMBER:
        case FieldType.DATETIME:
            return fieldSql
    }
}

const ROW = sqlNames.DATA_ROW_ALIAS
const ID_COLUMN = 'id'
const INSERTED_ROWS = 'inserted'
const CHANGED_ROWS = 'changed'
const UPDATE_TARGET = 'target'
const UPDATE_INPUT = 'input'
const UPDATE_INPUT_RECORD = 'record'
const DELETED_ROWS = 'deleted'
const PAGE_ROWS = 'page_rows'
const RECOUNT_LOCK_TIMEOUT = '2s'
const COUNTER_LOCK_TIMEOUT = '5s'
const TRUNCATE_LOCK_TIMEOUT = '2s'

export const dataTableDml = {
    increaseRecordCount,
    decreaseRecordCount,
    insertRows,
    getRow,
    getRows,
    listRows,
    countRows,
    updateRows,
    deleteRows,
    clearRows,
    recountRecords,
}

export type DataRow = Record<string, unknown> & {
    id: string
    created: string
    updated: string
}

export type DataPageRow = {
    row: DataRow
    cursorStartAfterValues: CursorStartAfterValues
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type ListRowsParams = DataTableParams & {
    fields: DataField[]
    returnFields: DataField[]
    filters: DataFilterGroup | undefined
    sort: DataSortKey[]
    position: DataPagePosition | null
    limit: number
}

type CountRowsParams = DataTableParams & {
    fields?: DataField[]
    filters?: DataFilterGroup
}

type SelectRowsParams = {
    manager: EntityManager
    source: string
    fields: DataField[]
    sortedDropdownFieldIds?: string[]
}

type AddDropdownOptionJoinsParams = {
    query: SelectQueryBuilder<ObjectLiteral>
    fieldIds: string[]
}

type IncreaseRecordCountParams = DataTableParams & {
    count: number
    limit: number | null
}

type DecreaseRecordCountParams = DataTableParams & {
    count: number
}

type InsertRowsParams = DataTableParams & {
    fieldIds: string[]
    returnFields: DataField[]
    rows: { id: string, values: Record<string, string | null> }[]
}

type GetRowParams = DataTableParams & {
    fields: DataField[]
    recordId: string
}

type UpdateRowsParams = DataTableParams & {
    fields: DataField[]
    rows: { id: string, values: Record<string, string | null> }[]
}

type GetRowsParams = DataTableParams & {
    fields: DataField[]
    recordIds: string[]
}

type DeleteRowsParams = DataTableParams & {
    fields: DataField[]
    recordIds: string[]
}

type RecountResult = {
    before: number
    after: number
}
