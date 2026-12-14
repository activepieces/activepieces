---
icon: 📚
---

# Knowledge Base

A project-scoped document store: users upload PDF/DOCX/TXT/CSV files, which are split into text chunks, optionally embedded with a vector model (768 dimensions unless `AP_KNOWLEDGE_BASE_EMBEDDING_DIMENSIONS` says otherwise), and stored for semantic similarity search. Agents search one or more KB files to retrieve context. All editions; requires `READ_KNOWLEDGE_BASE`/`WRITE_KNOWLEDGE_BASE` permissions, and an AI provider for embedding generation.

### Entities & services
- **knowledge_base_file** — links a project, a stored `file` record, and a `displayName` (unique `fileId`).
- **knowledge_base_chunk** — `content`, `chunkIndex` (0-based), `embedding` `vector(N)`, or `real[]` when pgvector is unavailable and Qdrant is set (nullable), `metadata` JSONB; indexed on `(projectId, knowledgeBaseFileId)`.
- `knowledgeBaseService`: `createFile`, `extractChunks`, `storeChunks`, `ingestFile` (extract → embed in batches of 50 → store), `search`, `listChunks`, `deleteFile`.
- **Vector index** — what `search` asks for nearest chunks: `pgvector` (raw SQL cosine `<=>`, the default) or Qdrant when `AP_QDRANT_URL` is set. `knowledgeBaseVectorIndex()` picks it. Postgres stays the source of truth either way.
- **knowledge_base_vector_outbox** — one row per file whose Qdrant copy is stale (`staleSince`); written by `knowledgeBaseVectorOutbox.markStale` in the same transaction as the chunk change, with or without Qdrant, so files changed while Qdrant was off are copied once it is back.
- Files under `packages/server/api/src/app/knowledge-base/`.

### How it works
- REST under `/v1/knowledge-base/files`: register existing file, `upload` (upload + synchronously extract+store chunks), list, delete, `.../chunks/count`, `.../extract-chunks`, `.../store-chunks`, `.../chunks`, and `.../search` (cosine similarity, scored, optional `similarityThreshold`, `metadataFilter` matching every key, and `query` text for hybrid search).
- Chunking (`knowledgeBaseChunker`): splits on Markdown headings, packs paragraphs up to `AP_KNOWLEDGE_BASE_CHUNK_SIZE` (2000), hard-splits long paragraphs with `AP_KNOWLEDGE_BASE_CHUNK_OVERLAP` (200), and repeats the heading on later chunks of a section. CSV repeats the header row in each chunk.
- Hybrid search: with `queryText`, vector and Postgres full-text candidates (4× the limit, 20–100) are fused with reciprocal rank fusion (k=60). Keyword hits that match every query term skip the similarity threshold.
- Extractors: `unpdf` (PDF), `mammoth` (DOCX), plain text.

### Gotchas
- **pgvector is not created by a migration** — the `AddPgVectorExtension` migration is a no-op because `CREATE EXTENSION` crash-loops managed Postgres where the app user lacks privileges.
- Instead `knowledgeBaseSeed` runs `knowledgeBaseSchema.ensure()` on **every boot** (under the migration lock, wrapped in `tryCatch`): creates the extension + table + indexes when available, else skips silently. Installing pgvector later activates KB on the next restart, no redeploy. PGLite bundles pgvector so CE works out of the box.
- Gating: backend `preHandler` throws `FEATURE_DISABLED` when the extension is absent (cached once observed); frontend hides the UI via the `PGVECTOR_AVAILABLE` flag.
- **No Knowledge Base section in local agent settings?** `docker-compose.dev.yml` runs plain `postgres:14.4` (no pgvector), unlike `docker-compose.yml`'s `pgvector/pgvector:0.8.0-pg14`. Swap the image, recreate the db container, restart the API. Check with `GET /api/v1/flags` → `PGVECTOR_AVAILABLE`.
- Allowed MIME types (`KB_ALLOWED_MIME_TYPES`): PDF, plain text, CSV, DOCX only.
- **`chunkIndex` is a place in the file, and one place holds one row.** `storeChunks` resolves every submitted chunk to an index before it writes anything. An id moves that row to the index and displaces whoever was sitting there. No id takes over the row already at that index, which is what keeps a chunk id stable when a file is indexed again. A repeated index keeps the last copy. A repeated id, or one naming no chunk of this file, is refused rather than guessed at. All of it runs in one transaction behind a `pessimistic_write` lock on the *file* row. Thirteen review rounds on this endpoint were the same bug in different payloads, so add a case to `knowledge-base-storage.test.ts` instead of a branch to the service.
- **Nothing in the database enforces one row per place.** There is no unique index on `(knowledgeBaseFileId, chunkIndex)`, so two writes arriving at once are held apart by that row lock alone, and the lock is a no-op on PGLite because it runs a single connection. The index ships with the indexing work.
- **Uploads are embedded when they arrive; older files are embedded on the agent's first search.** `uploadFile` embeds before writing and refuses a file it cannot index. Files from before that change get their missing embeddings from `embedMissingChunks`, which only the agent's knowledge-base tool calls, because the `/search` route is open to read-only members and indexing is a paid write. `isSearchable` still guards the search, so an agent says a file could not be indexed instead of reporting that it does not mention what was asked.
- **Qdrant is a copy of Postgres, synced through an outbox.** A write that changes a file's chunks calls `markFileStale` inside its transaction, then `refreshFile` after commit under a per-file `distributedLock`: it upserts the file's embedded chunks, deletes its other points, and removes the outbox row only if `staleSince` did not move. The `knowledge-base-vector-outbox` system job retries rows older than 30 s every minute. No Qdrant HTTP runs inside a Postgres transaction. A write that skips the service (a raw `UPDATE` in a test fixture) leaves Qdrant stale.
- **Qdrant search reads text from Postgres.** Points carry `projectId`, `knowledgeBaseFileId`, `chunkId`, `embeddedWith` and `metadata`; hits are looked up again by `projectId`, so a point left behind by a project's cascade delete is never returned.
- **The Qdrant copy is filled in the background, once per backfill version.** `ensure()` starts `backfill` under a `distributedLock` and sets `metadata.backfillVersion` on the collection when done. Bump `BACKFILL_VERSION` when the point payload changes, so old collections are copied again. Until the version matches, pgvector answers searches; without pgvector, Qdrant answers while the copy runs. A 404 from Qdrant drops the in-memory state, and the next call recreates the collection.
- **`ensure()` owns the `embedding` column, not the entity.** The entity still says `vector(768)`, but the column may be `vector(N)` or `real[]`. Never take a generated migration's `ALTER` on it.
- **Without pgvector, embeddings are `real[]`.** `ensure()` creates the column as `real[]` when the extension cannot be created and `AP_QDRANT_URL` is set. `embeddingStorage()` reads the column type; `isAvailable()` needs `vector`, or `real[]` plus Qdrant.
- **Changing the embedding size clears generated embeddings.** `ensure()` alters the `vector` column `USING NULL` (or nulls `real[]` rows of another length), and the re-embed job fills them again. If any row has `embeddedWith = 'supplied'`, it refuses and the knowledge base reports unavailable, because those vectors cannot be recreated. HNSW is only built up to 2000 dimensions.
- **The full-text index is built after boot.** `idx_kb_chunk_content_fts` (`to_tsvector('english', content)`) is created `CONCURRENTLY` outside the seed transaction; keyword search scans until it exists. It goes through `migrationHelpers.createIndexConcurrently` under a distributed lock, so two replicas never fight over a half-built index. The `english` config drops stopwords, and only a keyword hit that matches every query term skips the similarity threshold.
- **A failed Qdrant delete leaves orphan points.** `deleteFile` removes the Postgres rows first and only logs a Qdrant failure. Search drops orphans when it reads Postgres, so they cost space, not correctness.
- **pgvector's HNSW index loses filtered results.** When the planner picks it, `WHERE "projectId" = …` filters after the index returns `hnsw.ef_search` (40) candidates, so a small project gets fewer rows than `LIMIT`. Today the planner usually picks the `(projectId, knowledgeBaseFileId)` btree instead. Qdrant filters during the graph search.

### Key files
Entry point: `knowledgeBaseModule`, registered in `packages/server/api/src/app/app.ts`.

- `packages/server/api/src/app/knowledge-base/` — the whole backend slice: module, controller, service, both entities, the pgvector schema check, and the vector indexes (`knowledgeBaseVectorIndex`)
- `packages/server/api/src/app/database/seeds/knowledge-base-seed.ts` — the boot-time `ensure()` that creates the extension and table
- `packages/core/shared/src/lib/automation/knowledge-base/` — shared zod schemas
- `packages/web/src/features/agents/agent-tools/` — frontend API client, hooks, and the `KnowledgeBaseSection` component
- `packages/server/api/src/app/flags/flag.service.ts` — computes the `PGVECTOR_AVAILABLE` flag the UI gates on
- `packages/server/api/test/unit/app/knowledge-base/` and `packages/server/api/test/integration/ce/knowledge-base/` — service, validation, and upload tests

Paths verified 2026-12-14.
