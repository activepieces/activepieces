import { FieldType, isNil } from '@activepieces/shared'
import { EntityManager, ObjectLiteral, SelectQueryBuilder } from 'typeorm'
import { TableV2Entity } from '../table/table-v2.entity'
import { tableV2Service } from '../table/table-v2.service'
import { dataTableDdl } from './data-table-ddl'
import { sqlNames } from './sql-names'

async function increaseRecordCount({ manager, tableId, count, limit }: IncreaseRecordCountParams): Promise<RecordCountIncrease> {
    await setLockTimeout({ manager, timeout: COUNTER_LOCK_TIMEOUT })
    const recordCount = await lockRecordCount({ manager, tableId })
    if (isNil(recordCount)) {
        return RecordCountIncrease.TABLE_NOT_FOUND
    }
    if (!isNil(limit) && recordCount + count > limit) {
        return RecordCountIncrease.LIMIT_REACHED
    }
    await manager.query('UPDATE "table_v2" SET "recordCount" = "recordCount" + $2 WHERE "id" = $1', [tableId, count])
    return RecordCountIncrease.INCREASED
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

async function listRows({ manager, tableId, fields, limit }: ListRowsParams): Promise<DataRow[]> {
    return selectRows({ manager, source: sqlNames.dataTablePath(tableId), fields })
        .orderBy(`${ROW}."created"`)
        .addOrderBy(`${ROW}."seq"`)
        .limit(limit)
        .getRawMany<DataRow>()
}

async function updateRows({ manager, tableId, fields, rows }: UpdateRowsParams): Promise<DataRow[]> {
    const writtenFields = fields.filter((field) => rows.some((row) => Object.hasOwn(row.values, field.id)))
    if (writtenFields.length === 0) {
        return []
    }
    await lockRowsInIdOrder({ manager, tableId, recordIds: rows.map((row) => row.id), lock: RowLock.NO_KEY_UPDATE })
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

async function deleteRows({ manager, tableId, recordIds }: DeleteRowsParams): Promise<string[]> {
    await setLockTimeout({ manager, timeout: COUNTER_LOCK_TIMEOUT })
    await lockRecordCount({ manager, tableId })
    await lockRowsInIdOrder({ manager, tableId, recordIds, lock: RowLock.UPDATE })
    const deleteQuery = manager.createQueryBuilder()
        .delete()
        .from(sqlNames.dataTablePath(tableId))
        .where('"id" = ANY(CAST(:recordIds AS varchar[]))', { recordIds })
        .returning('*')
    const rows = await selectRows({ manager, source: DELETED_ROWS, fields: [] })
        .addCommonTableExpression(deleteQuery, DELETED_ROWS)
        .getRawMany<DataRow>()
    return rows.map((row) => row.id)
}

async function recountRecords({ manager, tableId }: DataTableParams): Promise<RecountResult | null> {
    const lockedTable = await tableV2Service.lockOne({ where: { id: tableId }, manager })
    if (isNil(lockedTable)) {
        return null
    }
    const before = lockedTable.recordCount
    const after = await countRows({ manager, tableId })
    if (before !== after) {
        await manager.query('UPDATE "table_v2" SET "recordCount" = $2 WHERE "id" = $1', [tableId, after])
    }
    return { before, after }
}

async function setLockTimeout({ manager, timeout }: { manager: EntityManager, timeout: string }): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${timeout}'`)
}

async function lockRowsInIdOrder({ manager, tableId, recordIds, lock }: LockRowsInIdOrderParams): Promise<void> {
    await manager.query(`SELECT "id" FROM ${sqlNames.dataTable(tableId)} WHERE "id" = ANY(CAST($1 AS varchar[])) ORDER BY "id" ${lock}`, [recordIds])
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

async function countRows({ manager, tableId }: DataTableParams): Promise<number> {
    const counted = await manager.createQueryBuilder()
        .select('CAST(count(*) AS int)', 'count')
        .from(sqlNames.dataTablePath(tableId), ROW)
        .getRawOne<{ count: number }>()
    return counted?.count ?? 0
}

function selectRows({ manager, source, fields }: SelectRowsParams): SelectQueryBuilder<ObjectLiteral> {
    const returnedDropdownFieldIds = fields.filter((field) => field.type === FieldType.STATIC_DROPDOWN).map((field) => field.id)
    const query = manager.createQueryBuilder()
        .select(`${ROW}."id"`, 'id')
        .addSelect(`${ROW}."created"`, 'created')
        .addSelect(`${ROW}."updated"`, 'updated')
        .from(source, ROW)
    for (const field of fields) {
        query.addSelect(fieldSelect(field), field.id)
    }
    for (const fieldId of returnedDropdownFieldIds) {
        const joinFieldParameter = `${sqlNames.optionJoinAliasName(fieldId)}_field`
        query.leftJoin(
            sqlNames.OPTION_TABLE,
            sqlNames.optionJoinAliasName(fieldId),
            `${sqlNames.optionJoinAlias(fieldId)}."id" = ${ROW}.${sqlNames.field(fieldId)} AND ${sqlNames.optionJoinAlias(fieldId)}."fieldId" = :${joinFieldParameter} AND ${sqlNames.optionJoinAlias(fieldId)}."deleted" IS NULL`,
            { [joinFieldParameter]: fieldId },
        )
    }
    return query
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
const COUNTER_LOCK_TIMEOUT = '5s'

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
    recountRecords,
}

export type DataRow = Record<string, unknown> & {
    id: string
    created: string
    updated: string
}

export enum RecordCountIncrease {
    INCREASED = 'INCREASED',
    LIMIT_REACHED = 'LIMIT_REACHED',
    TABLE_NOT_FOUND = 'TABLE_NOT_FOUND',
}

type DataField = {
    id: string
    type: FieldType
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type ListRowsParams = DataTableParams & {
    fields: DataField[]
    limit: number
}

type SelectRowsParams = {
    manager: EntityManager
    source: string
    fields: DataField[]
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
    recordIds: string[]
}

type RecountResult = {
    before: number
    after: number
}

type LockRowsInIdOrderParams = DataTableParams & {
    recordIds: string[]
    lock: RowLock
}

enum RowLock {
    UPDATE = 'FOR UPDATE',
    NO_KEY_UPDATE = 'FOR NO KEY UPDATE',
}
