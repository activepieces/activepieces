import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddAllowedHostsToAppConnection1890000000000 implements Migration {
    name = 'AddAllowedHostsToAppConnection1890000000000'
    breaking = false
    release = '0.96.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "app_connection" ADD COLUMN IF NOT EXISTS "allowedHosts" character varying array')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "app_connection" DROP COLUMN IF EXISTS "allowedHosts"')
    }
}
