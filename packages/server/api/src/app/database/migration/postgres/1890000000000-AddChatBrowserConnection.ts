import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddChatBrowserConnection1890000000000 implements Migration {
    name = 'AddChatBrowserConnection1890000000000'
    breaking = false
    release = '0.96.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "chat_browser_connection" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "scope" character varying NOT NULL,
                "userId" character varying(21),
                "provider" character varying NOT NULL,
                "apiKey" json NOT NULL,
                "idleTimeoutMinutes" integer NOT NULL,
                "maxDurationMinutes" integer NOT NULL,
                "stealthOnPublicSites" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_chat_browser_connection" PRIMARY KEY ("id")
            )
        `)

        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_chat_browser_connection_platform_user" ON "chat_browser_connection" ("platformId", "userId") WHERE "scope" = 'USER'
        `)

        await queryRunner.query(`
            CREATE UNIQUE INDEX "idx_chat_browser_connection_platform_scope" ON "chat_browser_connection" ("platformId") WHERE "scope" = 'PLATFORM'
        `)

        await queryRunner.query(`
            ALTER TABLE "chat_browser_connection"
            ADD CONSTRAINT "fk_chat_browser_connection_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `)

        await queryRunner.query(`
            ALTER TABLE "chat_browser_connection"
            ADD CONSTRAINT "fk_chat_browser_connection_user_id" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "chat_browser_connection" CASCADE')
    }
}
