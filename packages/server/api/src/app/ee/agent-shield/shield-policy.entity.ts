import { ShieldRule } from '@activepieces/core-guardrails'
import { BaseModel } from '@activepieces/core-utils'
import { Platform } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const ShieldPolicyEntity = new EntitySchema<ShieldPolicySchema>({
    name: 'shield_policy',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        rules: {
            type: 'jsonb',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_shield_policy_platform_id',
            columns: ['platformId'],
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
                foreignKeyConstraintName: 'fk_shield_policy_platform_id',
            },
        },
    },
})

export type ShieldPolicySchema = BaseModel<string> & {
    platformId: string
    rules: ShieldRule[]
    platform?: Platform
}
