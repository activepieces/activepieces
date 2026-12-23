import { createAction, Property } from '@activepieces/pieces-framework';
import type {
  GetPageResponse,
  UpdatePageResponse,
} from '@notionhq/client/build/src/api-endpoints';
import { notionAuth } from '../../auth';
import { notionClient } from '../../common/client';
import type { NotionAuthValue } from '../../common/types';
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
      "Moves a page under a different parent page (or into a database as a row). Use to reorganize a page by id; supply exactly one of the two parent ids (resolve via notion_search). Safe to retry — re-moving to the same parent is a no-op. Note: the API may reject re-parenting some workspace-level pages, and moving into a database requires the page's properties to match the database schema.",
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
        'Move the page under this page. Supply exactly one of New Parent Page ID or New Parent Database ID.',
      required: false,
    }),
    new_parent_database_id: Property.ShortText({
      displayName: 'New Parent Database ID',
      description:
        'Move the page into this database as a row. Supply exactly one of New Parent Page ID or New Parent Database ID. The page properties must match the database schema.',
      required: false,
    }),
  },
  async run(context) {
    const { page_id, new_parent_page_id, new_parent_database_id } =
      context.propsValue;

    if (!page_id) {
      throw new Error('Page ID is required');
    }
    if (
      (!new_parent_page_id && !new_parent_database_id) ||
      (new_parent_page_id && new_parent_database_id)
    ) {
      throw new Error(
        'Supply exactly one of New Parent Page ID or New Parent Database ID.'
      );
    }

    const client = notionClient.create({ auth: context.auth });

    try {
      const page = await client.pages.retrieve({ page_id });
      const targetId = new_parent_database_id ?? new_parent_page_id ?? '';
      if (isSameId({ a: currentParentId({ page }), b: targetId })) {
        return page;
      }
      const parent = new_parent_database_id
        ? {
            type: 'data_source_id',
            data_source_id: await getDataSourceId({
              auth: context.auth,
              databaseId: new_parent_database_id,
            }),
          }
        : { type: 'page_id', page_id: new_parent_page_id };
      return await client.request<UpdatePageResponse>({
        path: `pages/${encodeURIComponent(page_id)}/move`,
        method: 'post',
        body: { parent },
      });
    } catch (error) {
      const { message, code } = notionClient.parseError({ error });
      if (message?.includes('permissions') || code === 'unauthorized') {
        throw new Error(
          'Integration lacks required capabilities or the page/parent is not shared with it. Ensure your Notion integration has "Update content" capability and both the page and the target parent are shared with it.'
        );
      }
      throw error;
    }
  },
});

function currentParentId({
  page,
}: {
  page: GetPageResponse;
}): string | undefined {
  if (!('parent' in page)) {
    return undefined;
  }
  if (page.parent.type === 'page_id') {
    return page.parent.page_id;
  }
  if (page.parent.type === 'database_id') {
    return page.parent.database_id;
  }
  return undefined;
}

function isSameId({ a, b }: { a: string | undefined; b: string }): boolean {
  return (
    a !== undefined &&
    a.replace(/-/g, '').toLowerCase() === b.replace(/-/g, '').toLowerCase()
  );
}

async function getDataSourceId({
  auth,
  databaseId,
}: {
  auth: NotionAuthValue;
  databaseId: string;
}): Promise<string> {
  const client = notionClient.create({
    auth,
    notionVersion: DATA_SOURCES_NOTION_VERSION,
  });
  const database = await client.request<{ data_sources?: { id: string }[] }>({
    path: `databases/${encodeURIComponent(databaseId)}`,
    method: 'get',
  });
  const dataSourceId = database.data_sources?.[0]?.id;
  if (!dataSourceId) {
    throw new Error(
      `Notion returned no data source for database ${databaseId}. Check the New Parent Database ID.`
    );
  }
  return dataSourceId;
}

const DATA_SOURCES_NOTION_VERSION = '2025-09-03';
