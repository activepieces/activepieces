import { PieceUpgradeRun, PieceUpgradeRunStatus, Platform } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../../database/database-common'

type PieceUpgradeRunSchema = Omit<PieceUpgradeRun, 'revertedBy'> & {
    platform: Platform
}

export const PieceUpgradeRunEntity = new EntitySchema<PieceUpgradeRunSchema>({
    name: 'piece_upgrade_run',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        pieceName: {
            type: String,
            nullable: false,
        },
        targetVersion: {
            type: String,
            nullable: false,
        },
        type: {
            type: String,
            nullable: false,
        },
        revertOf: {
            ...ApIdSchema,
            nullable: true,
        },
        createdBy: {
            ...ApIdSchema,
            nullable: true,
        },
        status: {
            type: String,
            nullable: false,
        },
        total: {
            type: Number,
            nullable: false,
        },
        upgraded: {
            type: Number,
            nullable: false,
        },
        skipped: {
            type: Number,
            nullable: false,
        },
        failed: {
            type: Number,
            nullable: false,
        },
        results: {
            type: 'jsonb',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_piece_upgrade_run_platform_id_piece_name_created_id',
            columns: ['platformId', 'pieceName', 'created', 'id'],
            unique: false,
        },
        {
            name: 'idx_piece_upgrade_run_platform_id_piece_name_running',
            columns: ['platformId', 'pieceName'],
            where: `"status" = '${PieceUpgradeRunStatus.RUNNING}'`,
            unique: true,
        },
        {
            name: 'idx_piece_upgrade_run_revert_of',
            columns: ['revertOf'],
            where: '"revertOf" IS NOT NULL',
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
                referencedColumnName: 'id',
                foreignKeyConstraintName: 'fk_piece_upgrade_run_platform_id',
            },
        },
    },
})
