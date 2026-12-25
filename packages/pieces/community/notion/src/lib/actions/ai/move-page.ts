import { createAction, isNil, Property } from '@activepieces/pieces-framework';
import type { Client } from '@notionhq/client';
import type {
  GetPageResponse,
  UpdatePageResponse,
} from '@notionhq/client/build/src/api-endpoints';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import { notionMovePageActionOutputSchema } from '../../output-schemas';

export const movePageAction = createAction({
  auth: notionAuth,
  name: 'notion_move_page',
  classification: 'WRITE',
  displayName: 'Move Page',
  description:
    'Moves a page under a different parent page (or into a database as a row).',
  audience: 'ai',
  aiMetadata: {
    description:
      'Moves a page under a different parent page (or into a database as a row). Use to reorganize a page by id; supply exactly one of the three parent ids (resolve via notion_search). Safe to retry — re-moving to the same parent is a no-op. Moving into a database never adds columns to it: page values with no column of the same name and type are left out of the row. A database with several data sources needs New Parent Data Source ID. Note: the API may reject re-parenting some workspace-level pages.',
    idempotent: true,
  },
  outputSchema: notionMovePageActionOutputSchema,
  props: {
    page_id: Property.ShortText({
      displayName: 'Page ID',
      description: 'The id of the page to move. Resolve via notion_search.',
      required: true,
    }),
    new_parent_page_id: Property.ShortText({
      displayName: 'New Parent Page ID',
      description:
        'Move the page under this page. Supply exactly one of New Parent Page ID, New Parent Database ID or New Parent Data Source ID.',
      required: false,
    }),
    new_parent_database_id: Property.ShortText({
      displayName: 'New Parent Database ID',
      description:
        "Move the page into this database as a row. The database's columns are never changed: page values with no column of the same name and type are left out of the row. If the database has several data sources, use New Parent Data Source ID instead.",
      required: false,
    }),
    new_parent_data_source_id: Property.ShortText({
      displayName: 'New Parent Data Source ID',
      description:
        'Move the page into this data source of a database, as a row. Use when the database has several data sources; the error for New Parent Database ID lists them.',
      required: false,
    }),
  },
  async run(context) {
    const {
      page_id,
      new_parent_page_id,
      new_parent_database_id,
      new_parent_data_source_id,
    } = context.propsValue;

    if (!page_id) {
      throw new Error('Page ID is required');
    }
    const targets = [
      new_parent_page_id,
      new_parent_database_id,
      new_parent_data_source_id,
    ].filter((id) => !isNil(id) && id !== '');
    if (targets.length !== 1) {
      throw new Error(
        'Supply exactly one of New Parent Page ID, New Parent Database ID or New Parent Data Source ID.'
      );
    }

    const client = notionClient.create({ auth: context.auth });
    const dataSourceClient = notionClient.create({
      auth: context.auth,
      notionVersion: DATA_SOURCES_NOTION_VERSION,
    });

    try {
      const page = await client.pages.retrieve({ page_id });
      if (new_parent_page_id) {
        if (isSameId({ a: parentPageId({ page }), b: new_parent_page_id })) {
          return page;
        }
        return await movePage({
          client,
          pageId: page_id,
          body: { parent: { type: 'page_id', page_id: new_parent_page_id } },
        });
      }
      const target = new_parent_data_source_id
        ? await getDataSource({
            client: dataSourceClient,
            dataSourceId: new_parent_data_source_id,
          })
        : await getOnlyDataSource({
            client: dataSourceClient,
            databaseId: new_parent_database_id ?? '',
          });
      if (
        await isInDataSource({
          client: dataSourceClient,
          page,
          pageId: page_id,
          target,
        })
      ) {
        return page;
      }
      return await movePage({
        client,
        pageId: page_id,
        body: {
          parent: { type: 'data_source_id', data_source_id: target.id },
          missing_properties: 'omit',
        },
      });
    } catch (error) {
      if (notionClient.isExpiredAuth({ error })) {
        throw new Error(notionClient.expiredAuthMessage);
      }
      if (notionClient.isForbidden({ error })) {
        throw new Error(
          'Integration lacks required capabilities or the page/parent is not shared with it. Ensure your Notion integration has "Update content" capability and both the page and the target parent are shared with it.'
        );
      }
      throw error;
    }
  },
});

async function movePage({
  client,
  pageId,
  body,
}: {
  client: Client;
  pageId: string;
  body: Record<string, unknown>;
}): Promise<UpdatePageResponse> {
  return await client.request<UpdatePageResponse>({
    path: `pages/${encodeURIComponent(pageId)}/move`,
    method: 'post',
    body,
  });
}

function parentPageId({ page }: { page: GetPageResponse }): string | undefined {
  return 'parent' in page && page.parent.type === 'page_id'
    ? page.parent.page_id
    : undefined;
}

async function isInDataSource({
  client,
  page,
  pageId,
  target,
}: {
  client: Client;
  page: GetPageResponse;
  pageId: string;
  target: DataSourceTarget;
}): Promise<boolean> {
  if (
    !('parent' in page) ||
    page.parent.type !== 'database_id' ||
    !isSameId({ a: page.parent.database_id, b: target.databaseId })
  ) {
    return false;
  }
  const current = await client.request<{
    parent?: { data_source_id?: string };
  }>({
    path: `pages/${encodeURIComponent(pageId)}`,
    method: 'get',
  });
  return isSameId({ a: current.parent?.data_source_id, b: target.id });
}

function isSameId({ a, b }: { a: string | undefined; b: string }): boolean {
  return (
    a !== undefined &&
    a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase()
  );
}

async function getOnlyDataSource({
  client,
  databaseId,
}: {
  client: Client;
  databaseId: string;
}): Promise<DataSourceTarget> {
  const database = await client.request<{
    id: string;
    data_sources?: { id: string; name?: string }[];
  }>({
    path: `databases/${encodeURIComponent(databaseId)}`,
    method: 'get',
  });
  const dataSources = database.data_sources ?? [];
  if (dataSources.length === 0) {
    throw new Error(
      `Notion returned no data source for database ${databaseId}. Check the New Parent Database ID.`
    );
  }
  if (dataSources.length > 1) {
    throw new Error(
      `Database ${databaseId} has ${
        dataSources.length
      } data sources. Pass one of them as New Parent Data Source ID: ${dataSources
        .map((dataSource) => `"${dataSource.name ?? ''}" (${dataSource.id})`)
        .join(', ')}.`
    );
  }
  return { id: dataSources[0].id, databaseId: database.id };
}

async function getDataSource({
  client,
  dataSourceId,
}: {
  client: Client;
  dataSourceId: string;
}): Promise<DataSourceTarget> {
  const dataSource = await client.request<{
    id: string;
    parent?: { database_id?: string };
  }>({
    path: `data_sources/${encodeURIComponent(dataSourceId)}`,
    method: 'get',
  });
  return {
    id: dataSource.id,
    databaseId: dataSource.parent?.database_id ?? '',
  };
}

const DATA_SOURCES_NOTION_VERSION = '2025-09-03';

type DataSourceTarget = { id: string; databaseId: string };
