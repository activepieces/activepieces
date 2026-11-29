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

async function addField({ manager, tableId, fieldId, type }: AddFieldParams): Promise<void> {
    await setFieldChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} ADD COLUMN ${sqlNames.field(fieldId)} ${sqlTypeOf(type)}`)
}

async function dropField({ manager, tableId, fieldId }: DropFieldParams): Promise<void> {
    await setFieldChangeLockTimeout(manager)
    await manager.query(`ALTER TABLE ${sqlNames.dataTable(tableId)} DROP COLUMN ${sqlNames.field(fieldId)}`)
}

async function setFieldChangeLockTimeout(manager: EntityManager): Promise<void> {
    await manager.query(`SET LOCAL lock_timeout = '${FIELD_CHANGE_LOCK_TIMEOUT}'`)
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

const FIELD_CHANGE_LOCK_TIMEOUT = '3s'

export const dataTableDdl = {
    createDataTable,
    addField,
    dropField,
}

type DataTableParams = {
    manager: EntityManager
    tableId: string
}

type AddFieldParams = DataTableParams & {
    fieldId: string
    type: FieldType
}

type DropFieldParams = DataTableParams & {
    fieldId: string
}
