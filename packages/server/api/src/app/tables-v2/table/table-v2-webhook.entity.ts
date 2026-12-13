import { Flow, TableV2, TableV2Webhook } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type TableV2WebhookSchema = TableV2Webhook & {
    table: TableV2
    flow: Flow
}

export const TableV2WebhookEntity = new EntitySchema<TableV2WebhookSchema>({
    name: 'table_v2_webhook',
    columns: {
        ...BaseColumnSchemaPart,
        tableId: {
            ...ApIdSchema,
            nullable: false,
        },
        flowId: {
            ...ApIdSchema,
            nullable: false,
        },
        events: {
            type: String,
            array: true,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_table_v2_webhook_flow_id',
            columns: ['flowId'],
        },
        {
            name: 'idx_table_v2_webhook_table_id',
            columns: ['tableId'],
        },
    ],
    relations: {
        table: {
            type: 'many-to-one',
            target: 'table_v2',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'tableId',
                foreignKeyConstraintName: 'fk_table_v2_webhook_table_id',
            },
        },
        flow: {
            type: 'many-to-one',
            target: 'flow',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'flowId',
                foreignKeyConstraintName: 'fk_table_v2_webhook_flow_id',
            },
        },
    },
})
