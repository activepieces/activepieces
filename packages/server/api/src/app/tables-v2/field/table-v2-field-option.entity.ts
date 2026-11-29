import { TableV2Field, TableV2FieldOption } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type TableV2FieldOptionSchema = TableV2FieldOption & {
    field: TableV2Field
}

export const TableV2FieldOptionEntity = new EntitySchema<TableV2FieldOptionSchema>({
    name: 'table_v2_field_option',
    columns: {
        ...BaseColumnSchemaPart,
        fieldId: {
            ...ApIdSchema,
            nullable: false,
        },
        value: {
            type: 'text',
            nullable: false,
        },
        color: {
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
            name: 'idx_table_v2_field_option_field_id_lower_value',
            columns: ['fieldId', 'value'],
            unique: true,
            synchronize: false,
        },
    ],
    relations: {
        field: {
            type: 'many-to-one',
            target: 'table_v2_field',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'fieldId',
                foreignKeyConstraintName: 'fk_table_v2_field_option_field_id',
            },
        },
    },
})
