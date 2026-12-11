import { apId, ProjectId, sanitizeObjectForPostgresql } from '@activepieces/core-utils'
import { PutStoreEntryRequest, StoreEntry } from '@activepieces/shared'
import { repoFactory } from '../core/db/repo-factory'
import { StoreEntryEntity } from './store-entry-entity'

const storeEntryRepo = repoFactory<StoreEntry>(StoreEntryEntity)

export const storeEntryService = {
    async upsert({ projectId, request }: { projectId: ProjectId, request: PutStoreEntryRequest }): Promise<StoreEntry | null> {
        const value = sanitizeObjectForPostgresql(request.value)
        // Only overwrite value/updated on conflict. repo.upsert() also sets "id" = EXCLUDED."id",
        // which rewrites the primary key on every update, so no update can be HOT and the
        // table and its indexes bloat (constant autovacuum on store-entry in production).
        const insertResult = await storeEntryRepo()
            .createQueryBuilder()
            .insert()
            .values({
                id: apId(),
                key: request.key,
                value,
                projectId,
            })
            .orUpdate(['value', 'updated'], ['projectId', 'key'])
            .returning(['id', 'created', 'updated'])
            .execute()

        const row = insertResult.raw[0]
        return {
            projectId,
            key: request.key,
            value,
            id: row.id,
            created: row.created,
            updated: row.updated,
        }
    },
    async getOne({
        projectId,
        key,
    }: {
        projectId: ProjectId
        key: string
    }): Promise<StoreEntry | null> {
        return storeEntryRepo().findOneBy({
            projectId,
            key,
        })
    },
    async delete({
        projectId,
        key,
    }: {
        projectId: ProjectId
        key: string
    }): Promise<void> {
        await storeEntryRepo().delete({
            projectId,
            key,
        })
    },
}