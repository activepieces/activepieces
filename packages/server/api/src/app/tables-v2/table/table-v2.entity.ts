import { Folder, Project, TableV2, TableV2Field, TableV2Webhook } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

type TableV2Schema = TableV2 & {
    project: Project
    folder?: Folder
    fields: TableV2Field[]
    webhooks: TableV2Webhook[]
}

export const TableV2Entity = new EntitySchema<TableV2Schema>({
    name: 'table_v2',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: {
            ...ApIdSchema,
            nullable: false,
        },
        folderId: {
            ...ApIdSchema,
            nullable: true,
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
        trigger: {
            type: 'text',
            nullable: true,
        },
        status: {
            type: 'text',
            nullable: true,
        },
        recordCount: {
            type: Number,
            nullable: false,
            default: 0,
        },
        sourceTableId: {
            ...ApIdSchema,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_table_v2_project_id_external_id',
            columns: ['projectId', 'externalId'],
            unique: true,
        },
        {
            name: 'idx_table_v2_project_id_name',
            columns: ['projectId', 'name'],
        },
        {
            name: 'idx_table_v2_folder_id',
            columns: ['folderId'],
        },
        {
            name: 'idx_table_v2_source_table_id',
            columns: ['sourceTableId'],
            unique: true,
            where: '"sourceTableId" IS NOT NULL',
        },
    ],
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'projectId',
                foreignKeyConstraintName: 'fk_table_v2_project_id',
            },
        },
        folder: {
            type: 'many-to-one',
            target: 'folder',
            onDelete: 'SET NULL',
            nullable: true,
            joinColumn: {
                name: 'folderId',
                foreignKeyConstraintName: 'fk_table_v2_folder_id',
            },
        },
        fields: {
            type: 'one-to-many',
            target: 'table_v2_field',
            inverseSide: 'table',
        },
        webhooks: {
            type: 'one-to-many',
            target: 'table_v2_webhook',
            inverseSide: 'table',
        },
    },
})
