import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class AddShowOfficialTemplatesToPlatform1889000000000 implements Migration {
    name = 'AddShowOfficialTemplatesToPlatform1889000000000'
    breaking = false
    release = '0.96.0'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform"
            ADD "showOfficialTemplates" boolean NOT NULL DEFAULT false
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "platform" DROP COLUMN "showOfficialTemplates"
        `)
    }
}
