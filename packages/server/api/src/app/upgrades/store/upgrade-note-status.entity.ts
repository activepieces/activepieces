import { Platform, UpgradeNoteStatusRecord } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const UpgradeNoteStatusEntity = new EntitySchema<UpgradeNoteStatusSchema>({
    name: 'upgrade_note_status',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        noteId: {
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
            name: 'idx_upgrade_note_status_platform_id_note_id',
            columns: ['platformId', 'noteId'],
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
                foreignKeyConstraintName: 'fk_upgrade_note_status_platform_id',
            },
        },
    },
})

export type UpgradeNoteStatusSchema = UpgradeNoteStatusRecord & {
    id: string
    created: string
    updated: string
    platformId: string
    platform: Platform
}
