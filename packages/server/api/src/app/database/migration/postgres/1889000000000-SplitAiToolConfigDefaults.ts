import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class SplitAiToolConfigDefaults1889000000000 implements Migration {
    name = 'SplitAiToolConfigDefaults1889000000000'
    breaking = false
    release = '0.96.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "ai_tool_config" ADD COLUMN IF NOT EXISTS "isDefault" boolean NOT NULL DEFAULT true')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_ai_tool_config_platform_capability"')
        await queryRunner.query('CREATE UNIQUE INDEX IF NOT EXISTS "idx_ai_tool_config_platform_capability_provider" ON "ai_tool_config" ("platformId", "capability", "provider")')
        await queryRunner.query('CREATE UNIQUE INDEX IF NOT EXISTS "idx_ai_tool_config_platform_capability_default" ON "ai_tool_config" ("platformId", "capability") WHERE "isDefault" = true')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DELETE FROM "ai_tool_config" WHERE "isDefault" = false')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_ai_tool_config_platform_capability_default"')
        await queryRunner.query('DROP INDEX IF EXISTS "idx_ai_tool_config_platform_capability_provider"')
        await queryRunner.query('CREATE UNIQUE INDEX IF NOT EXISTS "idx_ai_tool_config_platform_capability" ON "ai_tool_config" ("platformId", "capability")')
        await queryRunner.query('ALTER TABLE "ai_tool_config" DROP COLUMN IF EXISTS "isDefault"')
    }
}
