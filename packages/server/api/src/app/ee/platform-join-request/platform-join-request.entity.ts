import { Platform, UserIdentity } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import { ApIdSchema, BaseColumnSchemaPart } from '../../database/database-common'

export const PlatformJoinRequestEntity = new EntitySchema<PlatformJoinRequestSchema>({
    name: 'platform_join_request',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: {
            ...ApIdSchema,
            nullable: false,
        },
        userIdentityId: {
            ...ApIdSchema,
            nullable: false,
        },
        email: {
            type: String,
            nullable: false,
        },
        status: {
            type: String,
            nullable: false,
        },
        actionByEmail: {
            type: String,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_platform_join_request_platform_id_user_identity_id',
            columns: ['platformId', 'userIdentityId'],
            unique: true,
        },
        {
            name: 'idx_platform_join_request_user_identity_id',
            columns: ['userIdentityId'],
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
                foreignKeyConstraintName: 'fk_platform_join_request_platform_id',
            },
        },
        userIdentity: {
            type: 'many-to-one',
            target: 'user_identity',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'userIdentityId',
                foreignKeyConstraintName: 'fk_platform_join_request_user_identity_id',
            },
        },
    },
})

export enum PlatformJoinRequestStatus {
    PENDING = 'PENDING',
    APPROVED = 'APPROVED',
    REJECTED = 'REJECTED',
}

export type PlatformJoinRequest = {
    id: string
    created: string
    updated: string
    platformId: string
    userIdentityId: string
    email: string
    status: PlatformJoinRequestStatus
    actionByEmail: string | null
}

type PlatformJoinRequestSchema = PlatformJoinRequest & {
    platform: Platform
    userIdentity: UserIdentity
}
