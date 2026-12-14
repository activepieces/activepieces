import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddKnowledgeBaseVectorOutbox1889000000000 implements Migration {
    name = 'AddKnowledgeBaseVectorOutbox1889000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "knowledge_base_vector_outbox" (
                "knowledgeBaseFileId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "staleSince" TIMESTAMP WITH TIME ZONE NOT NULL,
                CONSTRAINT "pk_knowledge_base_vector_outbox" PRIMARY KEY ("knowledgeBaseFileId"),
                CONSTRAINT "fk_kb_vector_outbox_kb_file_id" FOREIGN KEY ("knowledgeBaseFileId") REFERENCES "knowledge_base_file"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query('CREATE INDEX IF NOT EXISTS "idx_kb_vector_outbox_stale_since" ON "knowledge_base_vector_outbox" ("staleSince")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "knowledge_base_vector_outbox"')
    }
}
