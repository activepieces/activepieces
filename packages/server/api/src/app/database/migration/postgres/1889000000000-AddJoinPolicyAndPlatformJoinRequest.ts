import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddJoinPolicyAndPlatformJoinRequest1889000000000 implements Migration {
    name = 'AddJoinPolicyAndPlatformJoinRequest1889000000000'
    breaking = false
    release = '0.96.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "platform" ADD COLUMN IF NOT EXISTS "joinPolicy" character varying')
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "platform_join_request" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "userIdentityId" character varying(21) NOT NULL,
                "email" character varying NOT NULL,
                "status" character varying NOT NULL,
                "actionByEmail" character varying,
                CONSTRAINT "pk_platform_join_request" PRIMARY KEY ("id"),
                CONSTRAINT "fk_platform_join_request_platform_id" FOREIGN KEY ("platformId")
                    REFERENCES "platform" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "fk_platform_join_request_user_identity_id" FOREIGN KEY ("userIdentityId")
                    REFERENCES "user_identity" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_platform_join_request_platform_id_user_identity_id"
            ON "platform_join_request" ("platformId", "userIdentityId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_platform_join_request_user_identity_id"
            ON "platform_join_request" ("userIdentityId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "platform_join_request"')
        await queryRunner.query('ALTER TABLE "platform" DROP COLUMN IF EXISTS "joinPolicy"')
    }
}
