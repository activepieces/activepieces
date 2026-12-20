import { Platform, UpgradeItemStatusRecord } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const UpgradeItemStatusEntity = new EntitySchema<UpgradeItemStatusSchema>({
    name: 'upgrade_item_status',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        itemId: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
        },
        note: {
            type: String,
            nullable: true,
        },
        matchCountAtChange: {
            type: Number,
            nullable: false,
        },
        statusChangedBy: {
            ...ApIdSchema,
            nullable: true,
        },
        statusChangedAt: {
            type: 'timestamp with time zone',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_upgrade_item_status_platform_id_item_id',
            columns: ['platformId', 'itemId'],
            unique: true,
        },
    ],
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'platformId',
                foreignKeyConstraintName: 'fk_upgrade_item_status_platform_id',
            },
        },
    },
})

export type UpgradeItemStatusSchema = UpgradeItemStatusRecord & {
    id: string
    created: string
    updated: string
    platformId: string
    platform: Platform
}
