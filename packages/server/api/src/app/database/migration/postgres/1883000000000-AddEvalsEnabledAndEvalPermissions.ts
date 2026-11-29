import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddEvalsEnabledAndEvalPermissions1883000000000 implements Migration {
    name = 'AddEvalsEnabledAndEvalPermissions1883000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform_plan"
            ADD COLUMN IF NOT EXISTS "evalsEnabled" boolean NOT NULL DEFAULT false
        `)
        await queryRunner.query(`
            UPDATE "project_role"
            SET "permissions" = array_append("permissions", 'READ_EVAL')
            WHERE 'READ_FLOW' = ANY("permissions")
            AND NOT 'READ_EVAL' = ANY("permissions")
        `)
        await queryRunner.query(`
            UPDATE "project_role"
            SET "permissions" = array_append("permissions", 'WRITE_EVAL')
            WHERE 'WRITE_FLOW' = ANY("permissions")
            AND NOT 'WRITE_EVAL' = ANY("permissions")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "platform_plan" DROP COLUMN IF EXISTS "evalsEnabled"')
        await queryRunner.query(`
            UPDATE "project_role"
            SET "permissions" = array_remove(array_remove("permissions", 'READ_EVAL'), 'WRITE_EVAL')
        `)
    }
}
