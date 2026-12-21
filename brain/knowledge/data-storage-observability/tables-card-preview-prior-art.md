---
title: Tables card preview prior art
icon: 🧭
---

# Tables card preview prior art

How ten data/workflow products show tables on a page that lists many of them, and whether any of them preview
fields or rows without one or two calls per table. Gathered for the cross-project Tables card view (ENG-1661),
where each `TableCard` currently fires `fieldsApi.list` plus `recordsApi.list({ limit: 3 })` on mount. Sources
were read on 2026-12-13, pinned to the commits named under each product. Our own code is quoted at
`7b33305a85`.

## Summary

None of the ten products previews rows in a list of many tables. Most show a name, an icon or colour, and a
timestamp. The richest card is n8n's, which shows a column count, a size and timestamps. It gets them from
column metadata embedded in the list response plus one batched size call per page. Where row counts exist, they
are stored and refreshed in the background (Baserow, Grist) or read from catalog stats (n8n). None counts live
on every list request. Previews of actual data only appear once you open one table. One more thing matters more
than the prior art: our `recordsApi.list({ limit: 3 })` loads **every** record and cell of the table and only
then slices to 3. Each card is therefore a full-table read, not a small one.

| Product | Shows preview? | How fed | List metadata | Source |
| --- | --- | --- | --- | --- |
| Baserow | No (recently-viewed cards: name, icon, path) | Tables embedded in `/api/applications/`, one prefetch query | Table: id, name, order, database_id, data_sync. Row count stored in `TableUsage` but not serialized | [serializers.py](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/backend/src/baserow/contrib/database/api/tables/serializers.py#L94-L104) |
| NocoDB | No (OSS overview has action tiles only) | One cached `Model.list` per base. Counts are a separate per-table endpoint | id, title, meta.icon, order, type, pin, tags. No counts | [Model.ts](https://github.com/nocodb/nocodb/blob/09c46400ff5e5a1195bc471e117b1f5032cae2a3/packages/nocodb/src/models/Model.ts#L109-L159) |
| Teable | No (base card: emoji, colour, name) | One `tableMeta.findMany` plus one batched default-view lookup | id, name, icon, description, order, lastModifiedTime, defaultViewId | [table-open-api-v2.service.ts](https://github.com/teableio/teable/blob/e29dcc5a1561a01f548c26986cc606324c551a2c/apps/nestjs-backend/src/features/table/open-api/table-open-api-v2.service.ts#L231-L274) |
| APITable | No in the tree. Template cards show an uploaded cover image | Node tree (depth ≤ 2). `cover` is a stored column, joined into the template list | id, name, type, icon, flags, times. Field count `@JsonIgnore`d | [NodeInfoVo](https://github.com/apitable/apitable/blob/c9255a752a85913e2e6b362ff6c306b0fc3585df/backend-server/application/src/main/java/com/apitable/workspace/vo/NodeInfoVo.java) |
| Directus | No, and no item counts | `GET /collections` once at app load | collection, meta (icon, color, note, sort, group), schema | [collections.ts](https://github.com/directus/directus/blob/d104ddba0400fdc4302f28071a8870dbb25a1ce6/api/src/services/collections.ts#L333-L410) |
| Budibase | No (sidebar row: icon, name) | `GET /api/tables`, one `allDocs` call plus cached datasource entities | Full schema, views, primaryDisplay, timestamps. No row count | [table controller](https://github.com/Budibase/budibase/blob/b65515e50e22549c6ee06507d424497df9c8fee5/packages/server/src/api/controllers/table/index.ts#L129-L154) |
| n8n Data tables | No rows. Cards show a column count, MB size and times | Columns embedded in the paged list via a left join. Size from one `/limits` call for all tables | name, columns[], project, created/updated, sizeBytes (separate call) | [data-table.repository.ts](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/modules/data-table/backend/src/data-table.repository.ts#L329-L358) |
| Airtable (closed) | Not documented | List bases returns id/name/permissionLevel. Schema needs one call per base | No counts, times or schema in the list | [list-bases](https://airtable.com/developers/web/api/list-bases) |
| Notion (closed) | No rows | Search returns data sources with their full `properties` schema. Rows need a query per data source | title, icon, cover, properties, last_edited_time. No row count | [post-search](https://developers.notion.com/reference/post-search) |
| Grist | No (doc icon or initials over a generic thumb) | One home-DB query for all docs. Row counts are stored in `docs.usage`, written in the background | name, options (icon/appearance), updatedAt, usage JSON | [PinnedDocs.ts](https://github.com/gristlabs/grist-core/blob/a6ebc49809b5348219b832089080ac167a2b521c/app/client/ui/PinnedDocs.ts#L163-L170) |

## Baserow

Pinned `12ba26b8`.

- The workspace home lists `RecentlyViewed` cards showing name, icon, colour, path and "viewed X ago". No fields, no rows
  ([workspace.vue](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/web-frontend/modules/core/pages/workspace.vue#L147-L153),
  [RecentlyViewedCard.vue](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/web-frontend/modules/core/components/recentlyViewed/RecentlyViewedCard.vue#L1-L15)).
- Tables arrive embedded in `/api/applications/` through `DatabaseSerializer.tables`
  ([serializers.py](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/backend/src/baserow/contrib/database/api/serializers.py#L13-L50)).
  The per-database list is one `select_related`/`prefetch_related` query
  ([views.py](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/backend/src/baserow/contrib/database/api/tables/views.py#L192-L219)).
- `TableUsage.row_count` is a stored counter, kept up to date by Celery from a `TableUsageUpdate` delta table.
  Its docstring says the point is to avoid locking or recounting on writes
  ([models.py](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/backend/src/baserow/contrib/database/table/models.py#L903-L961)).
- Recently-viewed uses keyset paging, 20 per page by default and 100 at most
  ([last_viewed/views.py](https://github.com/baserow/baserow/blob/12ba26b8cea45bf3473cbcb3573d77bff89afd5f/backend/src/baserow/api/last_viewed/views.py#L39-L44)).

## NocoDB

Pinned `09c46400`.

- The OSS base overview only shows action tiles (create table, import, and so on)
  ([Overview.vue](https://github.com/nocodb/nocodb/blob/09c46400ff5e5a1195bc471e117b1f5032cae2a3/packages/nc-gui/components/project/Overview.vue#L82-L130)).
  The EE overview is a stub in this repo, so what it shows is unverified
  ([Page.vue](https://github.com/nocodb/nocodb/blob/09c46400ff5e5a1195bc471e117b1f5032cae2a3/packages/nc-gui/components/project/overview/Page.vue#L1-L3)).
- `GET /api/v2/meta/bases/:baseId/tables` → `Model.list`, cached in `NocoCache` and not paginated
  ([tables.service.ts](https://github.com/nocodb/nocodb/blob/09c46400ff5e5a1195bc471e117b1f5032cae2a3/packages/nocodb/src/services/tables.service.ts#L947-L982),
  [Model.ts](https://github.com/nocodb/nocodb/blob/09c46400ff5e5a1195bc471e117b1f5032cae2a3/packages/nocodb/src/models/Model.ts#L413-L460)).
- Row counts are a separate per-table call, `/api/v2/tables/:id/records/count`
  ([data-table.controller.ts](https://github.com/nocodb/nocodb/blob/09c46400ff5e5a1195bc471e117b1f5032cae2a3/packages/nocodb/src/controllers/data-table.controller.ts#L59-L76)).

## Teable

Pinned `e29dcc5a`.

- The base card shows an emoji, a colour derived from it, and the name
  ([BaseCard.tsx](https://github.com/teableio/teable/blob/e29dcc5a1561a01f548c26986cc606324c551a2c/apps/nextjs-app/src/features/app/blocks/space/BaseCard.tsx#L123-L170)).
- The table schema has `fields`/`views`/`records`, but the list omits them
  ([create.ts](https://github.com/teableio/teable/blob/e29dcc5a1561a01f548c26986cc606324c551a2c/packages/openapi/src/table/create.ts#L15-L69)).
  The base list takes only `orderBy` and has no paging
  ([get-base-list.ts](https://github.com/teableio/teable/blob/e29dcc5a1561a01f548c26986cc606324c551a2c/packages/openapi/src/space/get-base-list.ts#L16-L23)).

## APITable

Pinned `c9255a75`.

- `GET /node/tree` caps `depth` at 2
  ([NodeController](https://github.com/apitable/apitable/blob/c9255a752a85913e2e6b362ff6c306b0fc3585df/backend-server/application/src/main/java/com/apitable/workspace/controller/NodeController.java#L250-L272)).
  The field count (`mdFieldMapSize`) is computed but `@JsonIgnore`d
  ([NodeInfoVo](https://github.com/apitable/apitable/blob/c9255a752a85913e2e6b362ff6c306b0fc3585df/backend-server/application/src/main/java/com/apitable/workspace/vo/NodeInfoVo.java)).
- Template cards use a `cover` image a user uploaded, stored on the node and joined into the list
  ([NodeUpdateOpRo](https://github.com/apitable/apitable/blob/c9255a752a85913e2e6b362ff6c306b0fc3585df/backend-server/application/src/main/java/com/apitable/workspace/ro/NodeUpdateOpRo.java),
  [TemplateMapper.xml](https://github.com/apitable/apitable/blob/c9255a752a85913e2e6b362ff6c306b0fc3585df/backend-server/application/src/main/resources/mapper/template/TemplateMapper.xml#L100-L105)).
  That is a stored image, not a snapshot of the data.

## Directus

Pinned `d104ddba`.

- The Data Model list and the content sidebar show icon, colour, name and note. No counts
  ([CollectionItem.vue](https://github.com/directus/directus/blob/d104ddba0400fdc4302f28071a8870dbb25a1ce6/app/src/modules/settings/routes/data-model/collections/components/CollectionItem.vue)).
- `GET /collections` is fetched once into a Pinia store
  ([collections store](https://github.com/directus/directus/blob/d104ddba0400fdc4302f28071a8870dbb25a1ce6/app/src/stores/collections.ts)).
  GET responses are cached when `CACHE_ENABLED` is set
  ([respond.ts](https://github.com/directus/directus/blob/d104ddba0400fdc4302f28071a8870dbb25a1ce6/api/src/middleware/respond.ts)).

## Budibase

Pinned `b65515e5`.

- The sidebar row shows icon, name and a favourite button
  ([TableNavItem.svelte](https://github.com/Budibase/budibase/blob/b65515e50e22549c6ee06507d424497df9c8fee5/packages/builder/src/components/backend/TableNavigator/TableNavItem/TableNavItem.svelte)).
- `GET /api/tables` returns each table's full `schema` but no row count, from one CouchDB `allDocs` call
  ([table.ts](https://github.com/Budibase/budibase/blob/b65515e50e22549c6ee06507d424497df9c8fee5/packages/types/src/documents/workspace/table/table.ts),
  [getters.ts](https://github.com/Budibase/budibase/blob/b65515e50e22549c6ee06507d424497df9c8fee5/packages/server/src/sdk/workspace/tables/getters.ts#L94-L108)).

## n8n Data tables

Pinned `732e4f4d`. This is the closest match to our page.

- The card shows a column count (`columns.length + 1`), size in MB, updated/created times and a project badge.
  No rows
  ([DataTableCard.vue](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/frontend/editor-ui/src/features/core/dataTable/components/DataTableCard.vue)).
- The paged list (skip/take, `{count, data}`) left-joins column metadata and the project into each table, so the
  column count costs nothing extra
  ([data-table.repository.ts](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/modules/data-table/backend/src/data-table.repository.ts#L329-L358)).
- Size comes from one `GET /data-tables-global/limits` call for all tables
  ([aggregate controller](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/modules/data-table/backend/src/data-table-aggregate.controller.ts)).
  It reads `pg_total_relation_size` and never scans rows
  ([repository](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/modules/data-table/backend/src/data-table.repository.ts#L395-L425)).
  The result is cached for 5s, and callers share one in-flight query
  ([size-validator](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/modules/data-table/backend/src/data-table-size-validator.service.ts),
  [config](https://github.com/n8n-io/n8n/blob/732e4f4d9a84edf508bf386e065044c0b1618e02/packages/@n8n/config/src/configs/data-table.config.ts)).

## Airtable (closed source, docs only)

- List bases returns `id`, `name` and `permissionLevel`, 1000 per page with an offset cursor. No schema, counts
  or times ([list-bases](https://airtable.com/developers/web/api/list-bases)).
- Fields come from one schema call per base. That call returns no records and no counts
  ([get-base-schema](https://airtable.com/developers/web/api/get-base-schema)).
- The home screen docs describe a list/grid toggle and an app icon and colour. They describe no data preview
  ([home screen](https://support.airtable.com/articles/6915359572-airtable-home-screen)).
- 5 req/s per base, 50 req/s per user. Airtable suggests a caching proxy for read-heavy use
  ([rate-limits](https://airtable.com/developers/web/api/rate-limits)).

## Notion (closed source, docs only)

- Search with `filter.value: "data_source"` returns title, icon, cover, the full `properties` schema and
  `last_edited_time`. No rows, no row count
  ([post-search](https://developers.notion.com/reference/post-search)).
- `page_size` is at most 100 ([pagination](https://developers.notion.com/reference/pagination)). The rate limit is about 3 req/s
  per connection ([request-limits](https://developers.notion.com/reference/request-limits)).

## Grist

Pinned `a6ebc498`.

- A doc card shows `options.icon` or the doc's initials over a generic `ThumbPreview` background
  ([PinnedDocs.ts](https://github.com/gristlabs/grist-core/blob/a6ebc49809b5348219b832089080ac167a2b521c/app/client/ui/PinnedDocs.ts#L43-L46)).
  The list view shows name, icon and updated time
  ([DocList.ts](https://github.com/gristlabs/grist-core/blob/a6ebc49809b5348219b832089080ac167a2b521c/app/client/ui/DocList.ts#L171-L215)).
- One home-DB query loads all docs across workspaces
  ([HomeDBManager.ts](https://github.com/gristlabs/grist-core/blob/a6ebc49809b5348219b832089080ac167a2b521c/app/gen-server/lib/homedb/HomeDBManager.ts#L4131-L4172)).
- `docs.usage` stores `rowCount {total, per table}` and data size as JSON
  ([DocUsage.ts](https://github.com/gristlabs/grist-core/blob/a6ebc49809b5348219b832089080ac167a2b521c/app/common/DocUsage.ts#L1-L40)).
  The doc worker computes it after edits. `HostedMetadataManager` batches the writes for many docs, at most
  once per 60s ([HostedMetadataManager.ts](https://github.com/gristlabs/grist-core/blob/a6ebc49809b5348219b832089080ac167a2b521c/app/server/lib/HostedMetadataManager.ts#L27-L69)).
  This is the snapshot pattern: compute on write, debounce, and have the list just read a column.

## What this means for Activepieces

What our code does today:

- **Each card's row peek is a full-table read.** `recordService.list` ignores `limit` in SQL. It loads every
  record of the table (`MAX_RECORDS_PER_TABLE` defaults to 10,000), then every cell of every field (up to 100
  fields, so up to about 1M cells), formats them all, and only then runs `.slice(0, limit)`
  (`packages/server/api/src/app/tables/record/record.service.ts`, `recordService.list`). With 1,000 cards, that
  is 1,000 full scans.
- **The cross-project list already pays one `COUNT(*)` per table.** `tableService.list` adds
  `SELECT COUNT(*) FROM record WHERE tableId = table.id` as a correlated subquery when `includeRowCount` is set.
  The page size is capped at `crossProjectPage.MAX_PAGE_SIZE = 1000`
  (`packages/server/api/src/app/tables/table/table.service.ts`, `packages/server/api/src/app/project/cross-project-page.ts`).
  The leading `tableId` index (`idx_record_table_id_project_id_record_id`) keeps each count index-only, but the
  worst case is 1,000 × 10k index entries for one page.
- **A batched field helper already exists.** `fieldService.getAllByTableIds` does one query, but only for a
  single `projectId` (`packages/server/api/src/app/tables/field/field.service.ts`). The field index leads with
  `projectId` (`idx_field_project_id_table_id_name`), so a cross-project version should filter on
  `projectId IN (page's projects) AND tableId IN (page's tables)`.

Options:

1. **Field metadata in the list, no rows (recommended).** After the page query, run one more grouped query over
   the page's tables: `SELECT "tableId", COUNT(*), (array_agg(name ORDER BY position, created))[1:3] FROM field
   WHERE "projectId" IN (...) AND "tableId" IN (...) GROUP BY "tableId"`. Then attach `fieldCount` and
   `fieldNames` to each row. It reads at most 100 field rows per table, never touches `cell`, and adds about
   80 bytes of JSON per table (≈80 KB for a 1,000-table page). The card draws a header strip of column names
   with ghost rows. This is the n8n shape: columns ride along with the list, and data stays on the open table.
2. **A batched preview endpoint, fetched lazily for visible cards.** If design insists on real cell values, add
   an internal `POST /v1/tables/previews { tableIds }` capped at about 50 ids, behind the same `READ_TABLE`
   check. It uses one `LATERAL` query: the first 3 records per table by `id` (index order, no sort), joined to
   cells of the first 3 fields, with `LEFT(value, 60)`. The web calls it for cards in the viewport, batched,
   with React Query `staleTime`. That is ≤ 9 cells per table, ≈ 1 KB of JSON each, and 20 requests per 1,000
   tables instead of 2,000. No product in the sample does this, so it is our own design. It also sends cell
   values to a list surface, which needs a security sign-off.
3. **Stored snapshot on the table (Baserow/Grist pattern).** Add `rowCount`, `fieldCount` and a tiny `preview`
   jsonb to `table`, refreshed from record/field side effects through a debounced job. The list just reads
   columns, and that also removes the per-page `COUNT(*)`. The cost is a migration, a write-path job, and a
   preview that lags by up to the debounce window. Worth it only if the counts become hot.

**Recommendation:** ship option 1 now and drop the sample rows from the card. No product in the sample shows
rows on a many-tables page. Field names are enough to tell tables apart, and option 1 turns 2,000 calls into
zero extra calls (one extra query on the server per page). Keep option 3 in mind if the per-page `COUNT(*)`
shows up in slow-query logs. Whichever option is picked, stop calling `recordsApi.list` from the card: today it
reads whole tables.

## Gaps / unverified

- NocoDB EE and the Airtable home screen could show richer cards than the code or docs read here (the NocoDB EE
  page is a stub in OSS, and Airtable's UI is closed).
- n8n's `InstanceAiDataTablePreview.vue` (AI chat) was not read. It previews one table, not a list.
- Grist: `usage` is probably in the raw workspaces JSON (`docs.*` is selected), but the client type omits it and
  nothing confirmed it at runtime.
- Teable/Budibase: no list cache was found, but the search was not exhaustive.
- Ours: whether `table.updated` moves when a record changes was not traced. `recordService` only bumps
  `record.updated`, so the card's "Updated" time may reflect schema edits only.
- The cost figures for options 1 and 2 are estimates from the schema and indexes. No `EXPLAIN` was run.
