import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddUpgradeItemStatusAndCheckRunTables1889000000000 implements Migration {
    name = 'AddUpgradeItemStatusAndCheckRunTables1889000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "upgrade_item_status" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "itemId" character varying NOT NULL,
                "status" character varying NOT NULL,
                "note" character varying,
                "matchCountAtChange" integer NOT NULL,
                "statusChangedBy" character varying(21),
                "statusChangedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "pk_upgrade_item_status" PRIMARY KEY ("id"),
                CONSTRAINT "fk_upgrade_item_status_platform_id" FOREIGN KEY ("platformId")
                    REFERENCES "platform" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_upgrade_item_status_platform_id_item_id"
            ON "upgrade_item_status" ("platformId", "itemId")
        `)
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "upgrade_check_run" (
                "id" character varying(21) NOT NULL,
                "created" timestamp with time zone NOT NULL DEFAULT now(),
                "updated" timestamp with time zone NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "checkedAt" timestamp with time zone NOT NULL,
                "fingerprint" character varying NOT NULL,
                "results" jsonb NOT NULL,
                CONSTRAINT "pk_upgrade_check_run" PRIMARY KEY ("id"),
                CONSTRAINT "fk_upgrade_check_run_platform_id" FOREIGN KEY ("platformId")
                    REFERENCES "platform" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_upgrade_check_run_platform_id"
            ON "upgrade_check_run" ("platformId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "upgrade_check_run"')
        await queryRunner.query('DROP TABLE IF EXISTS "upgrade_item_status"')
    }
}
