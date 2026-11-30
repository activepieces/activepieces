import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddEnvSettingsToPlatformConfiguration1887000000000 implements Migration {
    name = 'AddEnvSettingsToPlatformConfiguration1887000000000'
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
            ADD COLUMN "executionDataRetentionDays" integer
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
            DROP COLUMN "executionDataRetentionDays"
        `)
    }
}
