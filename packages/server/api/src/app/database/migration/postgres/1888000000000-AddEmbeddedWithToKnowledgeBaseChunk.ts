import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddEmbeddedWithToKnowledgeBaseChunk1888000000000 implements Migration {
    name = 'AddEmbeddedWithToKnowledgeBaseChunk1888000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE IF EXISTS "knowledge_base_chunk" ADD COLUMN IF NOT EXISTS "embeddedWith" character varying')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE IF EXISTS "knowledge_base_chunk" DROP COLUMN IF EXISTS "embeddedWith"')
    }
}
