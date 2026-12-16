import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddToolChoicesToAgentConversation1890000000000 implements Migration {
    name = 'AddToolChoicesToAgentConversation1890000000000'
    breaking = false
    release = '0.96.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "agent_conversation" ADD COLUMN IF NOT EXISTS "toolChoices" jsonb')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "agent_conversation" DROP COLUMN IF EXISTS "toolChoices"')
    }
}
