import { ActivepiecesError, ErrorCode, FieldType } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { sqlNames } from './sql-names'

async function createDataTable({ manager, tableId }: DataTableParams): Promise<void> {
    const table = sqlNames.dataTable(tableId)
    await manager.query(`CREATE TABLE ${table} (
        "id" varchar(21) NOT NULL PRIMARY KEY,
        "created" timestamptz NOT NULL DEFAULT now(),
        "updated" timestamptz NOT NULL DEFAULT now(),
        "seq" bigint NOT NULL DEFAULT nextval('table_record_seq')
    )`)
    await manager.query(`CREATE UNIQUE INDEX ${sqlNames.dataTableCreatedSeqIndex(tableId)} ON ${table} ("created", "seq")`)
}

async function addColumn({ manager, tableId, fieldId, type }: AddColumnParams): Promise<void> {
    await assertColumnSlotLeft({ manager, tableId })
    await setColumnChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} ADD COLUMN ${sqlNames.fieldColumn(fieldId)} ${columnTypeOf(type)}`)
}

async function dropColumn({ manager, tableId, fieldId }: DropColumnParams): Promise<void> {
    await setColumnChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} DROP COLUMN ${sqlNames.fieldColumn(fieldId)}`)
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
    await manager.query(`SET LOCAL lock_timeout = '${DROP_LOCK_TIMEOUT}'`)
    await manager.query(`DROP TABLE IF EXISTS ${sqlNames.dataTable(tableId)}`)
}

async function assertColumnSlotLeft({ manager, tableId }: DataTableParams): Promise<void> {
    const rows: { slots: number }[] = await manager.query(
        'SELECT count(*)::int AS slots FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0',
        [sqlNames.dataTable(tableId)],
    )
    if (rows[0].slots >= MAX_COLUMN_SLOTS) {
        throw new ActivepiecesError({
            code: ErrorCode.VALIDATION,
            params: { message: 'This Table cannot take more Fields: deleted Fields still use database columns until the Table is rebuilt.' },
        })
    }
}

async function setColumnChangeLockTimeout(manager: EntityManager): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${COLUMN_CHANGE_LOCK_TIMEOUT}'`)
}

function columnTypeOf(type: FieldType): string {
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

const COLUMN_CHANGE_LOCK_TIMEOUT = '3s'
const DROP_LOCK_TIMEOUT = '2s'
const MAX_COLUMN_SLOTS = 1400

export const dataTableDdl = {
    createDataTable,
    addColumn,
    dropColumn,
    listOrphanDataTableIds,
    dropDataTable,
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type AddColumnParams = DataTableParams & {
    fieldId: string
    type: FieldType
}

type ListOrphanDataTableIdsParams = {
    manager: EntityManager
    afterTableId: string
    limit: number
}

type DropColumnParams = DataTableParams & {
    fieldId: string
}
