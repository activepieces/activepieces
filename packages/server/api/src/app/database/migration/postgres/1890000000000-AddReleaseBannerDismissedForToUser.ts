import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddReleaseBannerDismissedForToUser1890000000000 implements Migration {
    name = 'AddReleaseBannerDismissedForToUser1890000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "releaseBannerDismissedFor" character varying')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('ALTER TABLE "user" DROP COLUMN IF EXISTS "releaseBannerDismissedFor"')
    }
}
