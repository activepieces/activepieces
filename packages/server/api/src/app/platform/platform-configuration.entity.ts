import { Platform, PlatformConfiguration } from '@activepieces/shared'
import { EntitySchema } from 'typeorm'
import {
    ApIdSchema,
    BaseColumnSchemaPart,
} from '../database/database-common'
import { EncryptedObject } from '../helper/encryption'

export type PlatformConfigurationSchema = PlatformConfiguration & PlatformSettingsColumns & {
    platform: Platform
}

export const PlatformConfigurationEntity = new EntitySchema<PlatformConfigurationSchema>({
    name: 'platform_configuration',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: ApIdSchema,
        isProductTelemetryEnabled: {
            type: Boolean,
            nullable: false,
            default: true,
        },
        isInfraSetupTelemetryEnabled: {
            type: Boolean,
            nullable: false,
            default: true,
        },
        maxBarrierSignals: {
            type: Number,
            nullable: false,
            default: 10000,
        },
        aiSpecificModelsVisible: {
            type: Boolean,
            nullable: false,
            default: true,
        },
        defaultChatModel: {
            type: 'jsonb',
            nullable: true,
        },
        smtpHost: {
            type: String,
            nullable: true,
        },
        smtpPort: {
            type: Number,
            nullable: true,
        },
        smtpUsername: {
            type: String,
            nullable: true,
        },
        smtpPassword: {
            type: 'jsonb',
            nullable: true,
        },
        smtpSenderEmail: {
            type: String,
            nullable: true,
        },
        smtpSenderName: {
            type: String,
            nullable: true,
        },
        smtpTlsRejectUnauthorized: {
            type: Boolean,
            nullable: true,
        },
    },
    indices: [
        {
            name: 'idx_platform_configuration_platform_id',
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
                foreignKeyConstraintName: 'fk_platform_configuration_platform_id',
            },
        },
    },
})

export type PlatformSettingsColumns = {
    smtpHost: string | null
    smtpPort: number | null
    smtpUsername: string | null
    smtpPassword: EncryptedObject | null
    smtpSenderEmail: string | null
    smtpSenderName: string | null
    smtpTlsRejectUnauthorized: boolean | null
}
