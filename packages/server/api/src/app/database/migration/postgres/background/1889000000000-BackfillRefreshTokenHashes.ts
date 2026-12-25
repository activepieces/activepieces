import { tryCatch } from '@activepieces/core-utils'
import { AppConnectionType, CloudOAuth2ConnectionValue } from '@activepieces/shared'
import { QueryRunner } from 'typeorm'
import { sharedRefreshToken } from '../../../../app-connection/app-connection-service/oauth2/shared-refresh-token'
import { EncryptedObject, encryptUtils } from '../../../../helper/encryption'
import { BackgroundMigration } from '../../../background-migration'

export class BackfillRefreshTokenHashes1889000000000 implements BackgroundMigration {
    name = 'BackfillRefreshTokenHashes1889000000000'
    release = '0.96.0'
    transaction = false as const

    public async up(queryRunner: QueryRunner): Promise<void> {
        let lastId = ''
        let batch: StoredConnection[]
        do {
            batch = await queryRunner.query(`
                SELECT "id", "value" FROM "app_connection"
                 WHERE "type" = $1 AND "refreshTokenHashes" IS NULL AND "id" > $2
                 ORDER BY "id" LIMIT ${BATCH_SIZE}
            `, [AppConnectionType.CLOUD_OAUTH2, lastId])
            const rows = await Promise.all(batch.map(async (row) => ({ ...row, hashes: await hashesOf(row.value) })))
            await queryRunner.query(`
                UPDATE "app_connection" SET "refreshTokenHashes" = row."hashes"
                  FROM jsonb_to_recordset($1::jsonb) AS row("id" varchar, "value" jsonb, "hashes" varchar[])
                 WHERE "app_connection"."id" = row."id" AND "app_connection"."value" = row."value" AND "refreshTokenHashes" IS NULL
            `, [JSON.stringify(rows)])
            lastId = batch.at(-1)?.id ?? lastId
        } while (batch.length === BATCH_SIZE)
    }

    public async down(): Promise<void> {
        return
    }
}

async function hashesOf(stored: EncryptedObject): Promise<string[]> {
    const { data: value } = await tryCatch(() => encryptUtils.decryptObject<CloudOAuth2ConnectionValue>(stored))
    return value ? sharedRefreshToken.hashes(value) : []
}

const BATCH_SIZE = 500

type StoredConnection = {
    id: string
    value: EncryptedObject
}
