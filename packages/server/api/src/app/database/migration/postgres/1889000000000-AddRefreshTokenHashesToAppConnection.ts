import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'
import { migrationHelpers } from '../../migration-helpers'

export class AddRefreshTokenHashesToAppConnection1889000000000 implements Migration {
    name = 'AddRefreshTokenHashesToAppConnection1889000000000'
    breaking = false
    release = '0.96.0'
    transaction = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "app_connection" ADD COLUMN IF NOT EXISTS "refreshTokenHashes" character varying array')
        await migrationHelpers.createIndexConcurrently({
            queryRunner,
            name: 'idx_app_connection_refresh_token_hashes_gin',
            table: 'app_connection',
            using: 'GIN',
            columns: '"refreshTokenHashes"',
        })
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "app_connection" DROP COLUMN IF EXISTS "refreshTokenHashes"')
    }
}
