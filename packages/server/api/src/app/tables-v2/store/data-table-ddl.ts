import { FieldType } from '@activepieces/shared'
import { EntityManager } from 'typeorm'
import { sqlNames } from './sql-names'
import { tablesV2LockTimeouts } from './tables-v2-transactions-helper'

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

async function addField({ manager, tableId, fieldId, type }: AddFieldParams): Promise<void> {
    await setFieldChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} ADD COLUMN ${sqlNames.field(fieldId)} ${sqlTypeOf(type)}`)
}

async function setFieldChangeLockTimeout(manager: EntityManager): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${tablesV2LockTimeouts.fieldChange}'`)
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

export const dataTableDdl = {
    createDataTable,
    addField,
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type AddFieldParams = DataTableParams & {
    fieldId: string
    type: FieldType
}
