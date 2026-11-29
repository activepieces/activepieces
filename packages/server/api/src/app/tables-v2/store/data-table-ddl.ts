import { FieldType } from '@activepieces/shared'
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
    await setColumnChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} ADD COLUMN ${sqlNames.fieldColumn(fieldId)} ${columnTypeOf(type)}`)
}

async function dropColumn({ manager, tableId, fieldId }: DropColumnParams): Promise<void> {
    await setColumnChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} DROP COLUMN ${sqlNames.fieldColumn(fieldId)}`)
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
            return 'numeric'
        case FieldType.DATE:
        case FieldType.DATETIME:
            return 'timestamptz'
    }
}

const COLUMN_CHANGE_LOCK_TIMEOUT = '3s'

export const dataTableDdl = {
    createDataTable,
    addColumn,
    dropColumn,
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type AddColumnParams = DataTableParams & {
    fieldId: string
    type: FieldType
}

type DropColumnParams = DataTableParams & {
    fieldId: string
}
