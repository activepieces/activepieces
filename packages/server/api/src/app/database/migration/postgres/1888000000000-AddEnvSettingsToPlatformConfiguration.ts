import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddEnvSettingsToPlatformConfiguration1888000000000 implements Migration {
    name = 'AddEnvSettingsToPlatformConfiguration1888000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_configuration"
            ADD COLUMN "smtpHost" character varying,
            ADD COLUMN "smtpPort" integer,
            ADD COLUMN "smtpUsername" character varying,
            ADD COLUMN "smtpPassword" jsonb,
            ADD COLUMN "smtpSenderEmail" character varying,
            ADD COLUMN "smtpSenderName" character varying,
            ADD COLUMN "smtpTlsRejectUnauthorized" boolean,
            ADD COLUMN "allowOpenSignUp" boolean,
            ADD COLUMN "scimDefaultProjectRole" character varying,
            ADD COLUMN "maxRecordsPerTable" integer,
            ADD COLUMN "maxFieldsPerTable" integer,
            ADD COLUMN "triggerDefaultPollInterval" integer,
            ADD COLUMN "enableFlowOnPublish" boolean,
            ADD COLUMN "defaultConcurrentJobsLimit" integer,
            ADD COLUMN "projectRateLimiterEnabled" boolean,
            ADD COLUMN "webhookTimeoutSeconds" integer,
            ADD COLUMN "maxWebhookPayloadSizeMb" integer,
            ADD COLUMN "flowTimeoutSeconds" integer,
            ADD COLUMN "triggerTimeoutSeconds" integer,
            ADD COLUMN "triggerHooksTimeoutSeconds" integer,
            ADD COLUMN "eventDestinationTimeoutSeconds" integer,
            ADD COLUMN "flowRunLogInputTruncateThresholdKb" integer,
            ADD COLUMN "flowRunLogSliceThresholdKb" integer,
            ADD COLUMN "webhookPayloadInlineThresholdKb" integer,
            ADD COLUMN "enforceConnectionPieceBinding" boolean,
            ADD COLUMN "auditLogRetentionPaused" boolean,
            ADD COLUMN "toolSearchEnabled" boolean,
            ADD COLUMN "piecesSyncMode" character varying,
            ADD COLUMN "appWebhookSecrets" jsonb
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_configuration"
            DROP COLUMN "smtpHost",
            DROP COLUMN "smtpPort",
            DROP COLUMN "smtpUsername",
            DROP COLUMN "smtpPassword",
            DROP COLUMN "smtpSenderEmail",
            DROP COLUMN "smtpSenderName",
            DROP COLUMN "smtpTlsRejectUnauthorized",
            DROP COLUMN "allowOpenSignUp",
            DROP COLUMN "scimDefaultProjectRole",
            DROP COLUMN "maxRecordsPerTable",
            DROP COLUMN "maxFieldsPerTable",
            DROP COLUMN "triggerDefaultPollInterval",
            DROP COLUMN "enableFlowOnPublish",
            DROP COLUMN "defaultConcurrentJobsLimit",
            DROP COLUMN "projectRateLimiterEnabled",
            DROP COLUMN "webhookTimeoutSeconds",
            DROP COLUMN "maxWebhookPayloadSizeMb",
            DROP COLUMN "flowTimeoutSeconds",
            DROP COLUMN "triggerTimeoutSeconds",
            DROP COLUMN "triggerHooksTimeoutSeconds",
            DROP COLUMN "eventDestinationTimeoutSeconds",
            DROP COLUMN "flowRunLogInputTruncateThresholdKb",
            DROP COLUMN "flowRunLogSliceThresholdKb",
            DROP COLUMN "webhookPayloadInlineThresholdKb",
            DROP COLUMN "enforceConnectionPieceBinding",
            DROP COLUMN "auditLogRetentionPaused",
            DROP COLUMN "toolSearchEnabled",
            DROP COLUMN "piecesSyncMode",
            DROP COLUMN "appWebhookSecrets"
        `)
    }
}
