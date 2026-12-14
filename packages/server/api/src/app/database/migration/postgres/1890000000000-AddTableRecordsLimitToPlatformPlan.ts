import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddTableRecordsLimitToPlatformPlan1890000000000 implements Migration {
    name = 'AddTableRecordsLimitToPlatformPlan1890000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_plan"
            ADD COLUMN IF NOT EXISTS "tableRecordsLimit" integer
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_plan"
            DROP COLUMN IF EXISTS "tableRecordsLimit"
        `)
    }
}
