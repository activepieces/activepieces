import { Platform, UpgradeReportItem } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const UpgradeCheckRunEntity = new EntitySchema<UpgradeCheckRunSchema>({
    name: 'upgrade_check_run',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        checkedAt: {
            type: 'timestamp with time zone',
            nullable: false,
        },
        fingerprint: {
            type: String,
            nullable: false,
        },
        results: {
            type: 'jsonb',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_upgrade_check_run_platform_id',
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
                foreignKeyConstraintName: 'fk_upgrade_check_run_platform_id',
            },
        },
    },
})

export type UpgradeCheckRunResults = {
    breakingChanges: UpgradeReportItem[]
    builtIns: { target: string, items: UpgradeReportItem[] }[]
}

export type UpgradeCheckRun = {
    id: string
    created: string
    updated: string
    platformId: string
    checkedAt: string
    fingerprint: string
    results: UpgradeCheckRunResults
}

type UpgradeCheckRunSchema = UpgradeCheckRun & {
    platform: Platform
}
