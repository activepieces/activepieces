import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddAgentShield1890000000000 implements Migration {
    name = 'AddAgentShield1890000000000'
    breaking = false
    release = '0.96.0'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "shield_policy" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "rules" jsonb NOT NULL,
                CONSTRAINT "pk_shield_policy" PRIMARY KEY ("id"),
                CONSTRAINT "fk_shield_policy_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query('CREATE UNIQUE INDEX IF NOT EXISTS "idx_shield_policy_platform_id" ON "shield_policy" ("platformId")')
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "shield_event" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying,
                "conversationId" character varying,
                "toolName" character varying,
                "eventSource" character varying NOT NULL,
                "stage" character varying NOT NULL,
                "check" character varying NOT NULL,
                "ruleId" character varying NOT NULL,
                "ruleName" character varying NOT NULL,
                "action" character varying NOT NULL,
                "mode" character varying NOT NULL,
                "enforced" boolean NOT NULL,
                "score" double precision NOT NULL,
                "labels" character varying array NOT NULL,
                "sensitivity" character varying,
                "detection" character varying NOT NULL,
                "contentHash" character varying NOT NULL,
                CONSTRAINT "pk_shield_event" PRIMARY KEY ("id"),
                CONSTRAINT "fk_shield_event_platform_id" FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query('CREATE INDEX IF NOT EXISTS "idx_shield_event_platform_id_created_id" ON "shield_event" ("platformId", "created", "id")')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "shield_event"')
        await queryRunner.query('DROP TABLE IF EXISTS "shield_policy"')
    }
}
