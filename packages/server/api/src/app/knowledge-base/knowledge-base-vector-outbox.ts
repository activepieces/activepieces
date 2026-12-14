import { EntityManager } from 'typeorm'
import type { IndexedFile } from './knowledge-base-vector-index'

export const knowledgeBaseVectorOutbox = {
    async markStale({ entityManager, files }: { entityManager: EntityManager, files: IndexedFile[] }): Promise<void> {
        if (files.length === 0) {
            return
        }
        await entityManager.query(
            `INSERT INTO knowledge_base_vector_outbox ("knowledgeBaseFileId", "projectId", "staleSince")
             SELECT stale."knowledgeBaseFileId", stale."projectId", clock_timestamp()
             FROM unnest($1::varchar[], $2::varchar[]) AS stale("knowledgeBaseFileId", "projectId")
             ON CONFLICT ("knowledgeBaseFileId") DO UPDATE SET "staleSince" = clock_timestamp()`,
            [files.map((file) => file.knowledgeBaseFileId), files.map((file) => file.projectId)],
        )
    },
}
