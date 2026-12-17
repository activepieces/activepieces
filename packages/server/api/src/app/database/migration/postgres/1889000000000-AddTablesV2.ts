import { QueryRunner } from 'typeorm'
import { sqlNames } from '../../../tables-v2/store/sql-names'
import { Migration } from '../../migration'

export class AddTablesV21889000000000 implements Migration {
    name = 'AddTablesV21889000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('CREATE SEQUENCE IF NOT EXISTS "table_record_seq"')
        await queryRunner.query(`
            CREATE TABLE "table_v2" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "folderId" character varying(21),
                "externalId" character varying(128) NOT NULL,
                "name" text NOT NULL,
                "trigger" text,
                "status" text,
                "recordCount" integer NOT NULL DEFAULT '0',
                "sourceTableId" character varying(21),
                CONSTRAINT "PK_0f9443d4d2c208acb38981b19e9" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_table_v2_project_id_external_id" ON "table_v2" ("projectId", "externalId")')
        await queryRunner.query('CREATE INDEX "idx_table_v2_project_id_name" ON "table_v2" ("projectId", "name")')
        await queryRunner.query('CREATE INDEX "idx_table_v2_folder_id" ON "table_v2" ("folderId")')
        await queryRunner.query('CREATE UNIQUE INDEX "idx_table_v2_source_table_id" ON "table_v2" ("sourceTableId") WHERE "sourceTableId" IS NOT NULL')
        await queryRunner.query(`
            CREATE TABLE "table_v2_field" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "tableId" character varying(21) NOT NULL,
                "externalId" character varying(128) NOT NULL,
                "name" text NOT NULL,
                "type" text NOT NULL,
                "description" text,
                "position" integer NOT NULL,
                "deleted" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_0a37eb1fa4560e28eeb9e8e0fef" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_table_v2_field_table_id_external_id_non_soft_deleted" ON "table_v2_field" ("tableId", "externalId") WHERE "deleted" IS NULL')
        await queryRunner.query(`
            CREATE TABLE "table_v2_field_option" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "fieldId" character varying(21) NOT NULL,
                "value" text NOT NULL,
                "color" text,
                "position" integer NOT NULL,
                "deleted" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "PK_7dcd1e8e5d055e12b76d6bcdbce" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX "idx_table_v2_field_option_field_id_lower_value_non_soft_deleted" ON "table_v2_field_option" ("fieldId", lower("value")) WHERE "deleted" IS NULL')
        await queryRunner.query('CREATE INDEX "idx_table_v2_field_option_field_id" ON "table_v2_field_option" ("fieldId")')
        await queryRunner.query(`
            CREATE TABLE "table_v2_webhook" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "tableId" character varying(21) NOT NULL,
                "flowId" character varying(21) NOT NULL,
                "events" character varying array NOT NULL,
                CONSTRAINT "PK_e0a9aad76ea3ecd5e70446fe226" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query('CREATE INDEX "idx_table_v2_webhook_flow_id" ON "table_v2_webhook" ("flowId")')
        await queryRunner.query('CREATE INDEX "idx_table_v2_webhook_table_id" ON "table_v2_webhook" ("tableId")')
        await queryRunner.query('ALTER TABLE "table_v2" ADD CONSTRAINT "fk_table_v2_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE NO ACTION')
        await queryRunner.query('ALTER TABLE "table_v2" ADD CONSTRAINT "fk_table_v2_folder_id" FOREIGN KEY ("folderId") REFERENCES "folder"("id") ON DELETE SET NULL ON UPDATE NO ACTION')
        await queryRunner.query('ALTER TABLE "table_v2_field" ADD CONSTRAINT "fk_table_v2_field_table_id" FOREIGN KEY ("tableId") REFERENCES "table_v2"("id") ON DELETE CASCADE ON UPDATE NO ACTION')
        await queryRunner.query('ALTER TABLE "table_v2_field_option" ADD CONSTRAINT "fk_table_v2_field_option_field_id" FOREIGN KEY ("fieldId") REFERENCES "table_v2_field"("id") ON DELETE CASCADE ON UPDATE NO ACTION')
        await queryRunner.query('ALTER TABLE "table_v2_webhook" ADD CONSTRAINT "fk_table_v2_webhook_table_id" FOREIGN KEY ("tableId") REFERENCES "table_v2"("id") ON DELETE CASCADE ON UPDATE NO ACTION')
        await queryRunner.query('ALTER TABLE "table_v2_webhook" ADD CONSTRAINT "fk_table_v2_webhook_flow_id" FOREIGN KEY ("flowId") REFERENCES "flow"("id") ON DELETE CASCADE ON UPDATE NO ACTION')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const publicTables: { name: string }[] = await queryRunner.query(`
            SELECT tablename AS name
            FROM pg_tables
            WHERE schemaname = 'public'
        `)
        const dataTableNames = publicTables.map((table) => table.name).filter(sqlNames.isDataTableName)
        for (const name of dataTableNames) {
            await queryRunner.query(`DROP TABLE IF EXISTS "public".${sqlNames.quoteIdentifier(name)}`)
        }
        await queryRunner.query('DROP TABLE IF EXISTS "table_v2_webhook"')
        await queryRunner.query('DROP TABLE IF EXISTS "table_v2_field_option"')
        await queryRunner.query('DROP TABLE IF EXISTS "table_v2_field"')
        await queryRunner.query('DROP TABLE IF EXISTS "table_v2"')
        await queryRunner.query('DROP SEQUENCE IF EXISTS "table_record_seq"')
    }
}
