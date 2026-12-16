import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddPieceUpgradeRunTable1889000000000 implements Migration {
    name = 'AddPieceUpgradeRunTable1889000000000'
    breaking = false
    release = '0.96.0'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "piece_upgrade_run" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "pieceName" character varying NOT NULL,
                "targetVersion" character varying NOT NULL,
                "type" character varying NOT NULL,
                "revertOf" character varying(21),
                "createdBy" character varying(21),
                "status" character varying NOT NULL,
                "total" integer NOT NULL,
                "upgraded" integer NOT NULL,
                "skipped" integer NOT NULL,
                "failed" integer NOT NULL,
                "results" jsonb NOT NULL,
                CONSTRAINT "pk_piece_upgrade_run" PRIMARY KEY ("id"),
                CONSTRAINT "fk_piece_upgrade_run_platform_id" FOREIGN KEY ("platformId")
                    REFERENCES "platform"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_piece_upgrade_run_platform_id_piece_name_created_id"
            ON "piece_upgrade_run" ("platformId", "pieceName", "created", "id")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_piece_upgrade_run_platform_id_piece_name_running"
            ON "piece_upgrade_run" ("platformId", "pieceName")
            WHERE "status" = 'RUNNING'
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_piece_upgrade_run_revert_of"
            ON "piece_upgrade_run" ("revertOf")
            WHERE "revertOf" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP TABLE IF EXISTS "piece_upgrade_run"')
    }
}
