import { ActivepiecesError, ErrorCode, FieldType } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { sqlNames } from './sql-names'
import { TABLES_V2_LOCK_TIMEOUT } from './tables-v2-transactions-helper'

async function createDataTable({ manager, tableId, fields }: CreateDataTableParams): Promise<void> {
    const table = sqlNames.dataTable(tableId)
    const fieldColumns = fields.map((field) => `,\n        ${sqlNames.field(field.id)} ${sqlTypeOf(field.type)}`).join('')
    await manager.query(`CREATE TABLE ${table} (
        "id" varchar(21) NOT NULL PRIMARY KEY,
        "created" timestamptz NOT NULL DEFAULT now(),
        "updated" timestamptz NOT NULL DEFAULT now(),
        "seq" bigint NOT NULL DEFAULT nextval('table_record_seq')${fieldColumns}
    )`)
    await manager.query(`CREATE UNIQUE INDEX ${sqlNames.dataTableCreatedSeqIndex(tableId)} ON ${table} ("created", "seq")`)
}

async function addField({ manager, tableId, fieldId, type }: AddFieldParams): Promise<void> {
    await assertFieldSlotLeft({ manager, tableId })
    await setFieldChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} ADD COLUMN ${sqlNames.field(fieldId)} ${sqlTypeOf(type)}`)
}

async function dropField({ manager, tableId, fieldId }: DropFieldParams): Promise<void> {
    await setFieldChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} DROP COLUMN ${sqlNames.field(fieldId)}`)
}

async function listOrphanDataTableIds({ manager, afterTableId, limit }: ListOrphanDataTableIdsParams): Promise<string[]> {
    const rows: { name: string }[] = await manager.query(
        `SELECT c.relname AS name
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = $1
            AND c.relkind = 'r'
            AND starts_with(c.relname, $2)
            AND c.relname > ($2 || $3)
            AND NOT EXISTS (SELECT 1 FROM "table_v2" t WHERE $2 || t."id" = c.relname)
        ORDER BY c.relname
        LIMIT $4`,
        [sqlNames.DATA_TABLE_SCHEMA, sqlNames.DATA_TABLE_PREFIX, afterTableId, limit],
    )
    return rows.map((row) => sqlNames.tableIdOfDataTableName(row.name)).filter((id): id is string => id !== null)
}

async function dropDataTable({ manager, tableId }: DataTableParams): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${TABLES_V2_LOCK_TIMEOUT}'`)
    await manager.query(`DROP TABLE IF EXISTS ${sqlNames.dataTable(tableId)}`)
}

async function assertFieldSlotLeft({ manager, tableId }: DataTableParams): Promise<void> {
    const rows: { slots: number }[] = await manager.query(
        'SELECT count(*)::int AS slots FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0',
        [sqlNames.dataTable(tableId)],
    )
    if (rows[0].slots >= MAX_FIELD_SLOTS) {
        throw new ActivepiecesError({
            code: ErrorCode.TABLES_LIMIT_EXCEEDED,
            params: { message: 'This Table cannot take more Fields: deleted Fields still use database columns until the Table is rebuilt.' },
        })
    }
}

async function setFieldChangeLockTimeout(manager: EntityManager): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${TABLES_V2_LOCK_TIMEOUT}'`)
}

function sqlTypeOf(type: FieldType): string {
    switch (type) {
        case FieldType.TEXT:
        case FieldType.STATIC_DROPDOWN:
            return 'text'
        case FieldType.NUMBER:
            return 'double precision'
        case FieldType.DATE:
            return 'date'
        case FieldType.DATETIME:
            return 'timestamptz'
    }
}

const MAX_FIELD_SLOTS = 1400

export const dataTableDdl = {
    createDataTable,
    addField,
    dropField,
    listOrphanDataTableIds,
    dropDataTable,
    sqlTypeOf,
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type CreateDataTableParams = DataTableParams & {
    fields: { id: string, type: FieldType }[]
}

type AddFieldParams = DataTableParams & {
    fieldId: string
    type: FieldType
}

type ListOrphanDataTableIdsParams = {
    manager: EntityManager
    afterTableId: string
    limit: number
}

type DropFieldParams = DataTableParams & {
    fieldId: string
}
