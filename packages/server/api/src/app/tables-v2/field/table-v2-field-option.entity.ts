import { TableV2Field, TableV2FieldOption } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type TableV2FieldOptionSchema = TableV2FieldOption & {
    deleted: Date | null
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
        deleted: {
            type: 'timestamp with time zone',
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_table_v2_field_option_field_id_lower_value_non_soft_deleted',
            columns: ['fieldId', 'value'],
            unique: true,
            where: '"deleted" IS NULL',
            synchronize: false,
        },
        {
            name: 'idx_table_v2_field_option_field_id',
            columns: ['fieldId'],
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
