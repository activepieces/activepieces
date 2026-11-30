import { DefaultProjectRole, Platform, PlatformConfiguration } from '@activepieces/shared'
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
        allowOpenSignUp: {
            type: Boolean,
            nullable: true,
        },
        scimDefaultProjectRole: {
            type: String,
            nullable: true,
        },
        maxRecordsPerTable: {
            type: Number,
            nullable: true,
        },
        maxFieldsPerTable: {
            type: Number,
            nullable: true,
        },
        triggerDefaultPollInterval: {
            type: Number,
            nullable: true,
        },
        enableFlowOnPublish: {
            type: Boolean,
            nullable: true,
        },
        defaultConcurrentJobsLimit: {
            type: Number,
            nullable: true,
        },
        projectRateLimiterEnabled: {
            type: Boolean,
            nullable: true,
        },
        webhookTimeoutSeconds: {
            type: Number,
            nullable: true,
        },
        maxWebhookPayloadSizeMb: {
            type: Number,
            nullable: true,
        },
        executionDataRetentionDays: {
            type: Number,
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
    allowOpenSignUp: boolean | null
    scimDefaultProjectRole: DefaultProjectRole | null
    maxRecordsPerTable: number | null
    maxFieldsPerTable: number | null
    triggerDefaultPollInterval: number | null
    enableFlowOnPublish: boolean | null
    defaultConcurrentJobsLimit: number | null
    projectRateLimiterEnabled: boolean | null
    webhookTimeoutSeconds: number | null
    maxWebhookPayloadSizeMb: number | null
    executionDataRetentionDays: number | null
}
