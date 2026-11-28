import { apId } from '@activepieces/core-utils'
import { QueryRunner } from 'typeorm'
import { Migration } from '../../migration'

export class BackfillSsoProviderFromPlatform1886000000000 implements Migration {
    name = 'BackfillSsoProviderFromPlatform1886000000000'
    breaking = false
    release = '0.95.0'
    transaction = true

    public async up(queryRunner: QueryRunner): Promise<void> {
        const platforms: PlatformSamlRow[] = await queryRunner.query(`
            SELECT "id" AS "platformId"
            FROM "platform"
            WHERE jsonb_typeof("federatedAuthProviders"->'saml') = 'object'
        `)
        if (platforms.length > 0) {
            const placeholders = platforms.map((_, index) => {
                const offset = index * 2
                return `($${offset + 1}, $${offset + 2})`
            })
            const params = platforms.flatMap((platform) => [apId(), platform.platformId])
            await queryRunner.query(`
                INSERT INTO "sso_provider" ("id", "platformId", "protocol", "status", "config")
                SELECT v."id", p."id", 'SAML', 'ENABLED', p."federatedAuthProviders"->'saml' || jsonb_build_object('spEntityId', 'Activepieces')
                FROM (VALUES ${placeholders.join(', ')}) AS v("id", "platformId")
                JOIN "platform" p ON p."id" = v."platformId"
                ON CONFLICT ("platformId") WHERE "status" <> 'DRAFT'
                DO UPDATE SET
                    "status" = 'ENABLED',
                    "config" = EXCLUDED."config" || jsonb_build_object('spEntityId', COALESCE("sso_provider"."config"->'spEntityId', to_jsonb('Activepieces'::text))),
                    "updated" = now()
                WHERE "sso_provider"."status" <> 'ENABLED'
                    OR ("sso_provider"."config" - 'spEntityId') <> (EXCLUDED."config" - 'spEntityId')
            `, params)
        }
        await queryRunner.query(`
            UPDATE "sso_provider" s
            SET "status" = 'DISABLED', "updated" = now()
            FROM "platform" p
            WHERE s."platformId" = p."id"
                AND s."status" = 'ENABLED'
                AND jsonb_typeof(p."federatedAuthProviders"->'saml') IS DISTINCT FROM 'object'
        `)
    }

    public async down(): Promise<void> {
    }
}

type PlatformSamlRow = {
    platformId: string
}
