import { QueryRunner } from 'typeorm'
import { system } from '../../../helper/system/system'
import { BACKGROUND_MIGRATIONS_TABLE } from '../../background-migration-runner'
import { Migration } from '../../migration'
import { migrationHelpers } from '../../migration-helpers'
import { BackfillRefreshTokenHashes1889000000000 } from './background/1889000000000-BackfillRefreshTokenHashes'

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
        await migrationHelpers.withBackgroundMigrationLock({
            log: system.globalLogger(),
            migration: BackfillRefreshTokenHashes1889000000000,
            fn: async () => {
                await queryRunner.query(`DELETE FROM "${BACKGROUND_MIGRATIONS_TABLE}" WHERE "name" = $1`, [new BackfillRefreshTokenHashes1889000000000().name])
                await queryRunner.query('ALTER TABLE "app_connection" DROP COLUMN IF EXISTS "refreshTokenHashes"')
            },
        })
    }
}
