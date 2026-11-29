import { TableV2, TableV2Field, TableV2FieldOption } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type TableV2FieldSchema = TableV2Field & {
    table: TableV2
    options: TableV2FieldOption[]
}

export const TableV2FieldEntity = new EntitySchema<TableV2FieldSchema>({
    name: 'table_v2_field',
    columns: {
        ...BaseColumnSchemaPart,
        tableId: {
            ...ApIdSchema,
            nullable: false,
        },
        externalId: {
            type: String,
            length: 128,
            nullable: false,
        },
        name: {
            type: 'text',
            nullable: false,
        },
        type: {
            type: 'text',
            nullable: false,
        },
        description: {
            type: 'text',
            nullable: true,
        },
        position: {
            type: Number,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_table_v2_field_table_id_external_id',
            columns: ['tableId', 'externalId'],
            unique: true,
        },
    ],
    relations: {
        table: {
            type: 'many-to-one',
            target: 'table_v2',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'tableId',
                foreignKeyConstraintName: 'fk_table_v2_field_table_id',
            },
        },
        options: {
            type: 'one-to-many',
            target: 'table_v2_field_option',
            inverseSide: 'field',
        },
    },
})
