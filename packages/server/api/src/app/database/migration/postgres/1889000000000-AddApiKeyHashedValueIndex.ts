import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'
import { migrationHelpers } from '../../migration-helpers'

// API key auth looks keys up by "hashedValue"; without this index every lookup is a seq scan.
// Non-unique: existing rows were never constrained, so a UNIQUE build could fail on deploy.
export class AddApiKeyHashedValueIndex1889000000000 implements Migration {
    name = 'AddApiKeyHashedValueIndex1889000000000'
    breaking = false
    release = '0.96.0'
    // CREATE INDEX CONCURRENTLY refuses to run inside a transaction.
    transaction = false

    public async up(queryRunner: QueryRunner): Promise<void> {
        await migrationHelpers.createIndexConcurrently({
            queryRunner,
            name: 'idx_api_key_hashed_value',
            table: 'api_key',
            columns: '"hashedValue"',
        })
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await migrationHelpers.dropIndexConcurrently({
            queryRunner,
            name: 'idx_api_key_hashed_value',
        })
    }
}
