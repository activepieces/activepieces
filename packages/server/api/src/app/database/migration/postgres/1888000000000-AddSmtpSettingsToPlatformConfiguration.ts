import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddSmtpSettingsToPlatformConfiguration1888000000000 implements Migration {
    name = 'AddSmtpSettingsToPlatformConfiguration1888000000000'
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
            ADD COLUMN "smtpTlsRejectUnauthorized" boolean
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
            DROP COLUMN "smtpTlsRejectUnauthorized"
        `)
    }
}
