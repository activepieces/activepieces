import { ChatBrowserConnection, Platform, User } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../../database/database-common'
import { EncryptedObject } from '../../../helper/encryption'

export const ChatBrowserConnectionEntity = new EntitySchema<ChatBrowserConnectionSchema>({
    name: 'chat_browser_connection',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        scope: {
            type: String,
            nullable: false,
        },
        userId: {
            ...ApIdSchema,
            nullable: true,
        },
        provider: {
            type: String,
            nullable: false,
        },
        apiKey: {
            type: 'json',
            nullable: false,
        },
        idleTimeoutMinutes: {
            type: Number,
            nullable: false,
        },
        maxDurationMinutes: {
            type: Number,
            nullable: false,
        },
        stealthOnPublicSites: {
            type: Boolean,
            nullable: false,
            default: false,
        },
    },
    indices: [
        {
            name: 'idx_chat_browser_connection_platform_user',
            columns: ['platformId', 'userId'],
            unique: true,
            where: '"scope" = \'USER\'',
        },
        {
            name: 'idx_chat_browser_connection_platform_scope',
            columns: ['platformId'],
            unique: true,
            where: '"scope" = \'PLATFORM\'',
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
                foreignKeyConstraintName: 'fk_chat_browser_connection_platform_id',
            },
        },
        user: {
            type: 'many-to-one',
            target: 'user',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'userId',
                foreignKeyConstraintName: 'fk_chat_browser_connection_user_id',
            },
        },
    },
})

export type ChatBrowserConnectionSchema = ChatBrowserConnection & {
    apiKey: EncryptedObject
    platform: Platform
    user: User
}
