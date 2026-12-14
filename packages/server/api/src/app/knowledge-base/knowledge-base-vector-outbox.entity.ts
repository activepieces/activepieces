import { EntitySchema } from 'typeorm'
import { ApIdSchema } from '../database/database-common'

type KnowledgeBaseVectorOutboxSchema = {
    knowledgeBaseFileId: string
    projectId: string
    staleSince: string
}

export const KnowledgeBaseVectorOutboxEntity = new EntitySchema<KnowledgeBaseVectorOutboxSchema>({
    name: 'knowledge_base_vector_outbox',
    columns: {
        knowledgeBaseFileId: {
            ...ApIdSchema,
            primary: true,
        },
        projectId: {
            ...ApIdSchema,
            nullable: false,
        },
        staleSince: {
            type: 'timestamp with time zone',
            nullable: false,
        },
    },
    indices: [
        {
            name: 'idx_kb_vector_outbox_stale_since',
            columns: ['staleSince'],
        },
    ],
})
