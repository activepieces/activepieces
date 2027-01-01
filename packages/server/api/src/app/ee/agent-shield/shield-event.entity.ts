import { ShieldEvent } from '@activepieces/core-guardrails'
import { Platform } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const ShieldEventEntity = new EntitySchema<ShieldEventSchema>({
    name: 'shield_event',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        projectId: {
            type: String,
            nullable: true,
        },
        conversationId: {
            type: String,
            nullable: true,
        },
        toolName: {
            type: String,
            nullable: true,
        },
        eventSource: {
            type: String,
            nullable: false,
        },
        stage: {
            type: String,
            nullable: false,
        },
        check: {
            type: String,
            nullable: false,
        },
        ruleId: {
            type: String,
            nullable: false,
        },
        ruleName: {
            type: String,
            nullable: false,
        },
        action: {
            type: String,
            nullable: false,
        },
        mode: {
            type: String,
            nullable: false,
        },
        enforced: {
            type: Boolean,
            nullable: false,
        },
        score: {
            type: 'double precision',
            nullable: false,
        },
        labels: {
            type: String,
            array: true,
            nullable: false,
        },
        sensitivity: {
            type: String,
            nullable: true,
        },
        detection: {
            type: String,
            nullable: false,
        },
        contentHash: {
            type: String,
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_shield_event_platform_id_created_id',
            columns: ['platformId', 'created', 'id'],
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
                foreignKeyConstraintName: 'fk_shield_event_platform_id',
            },
        },
    },
})

export type ShieldEventSchema = Omit<ShieldEvent, 'created'> & {
    contentHash: string
    created: string
    updated: string
    platform?: Platform
}
