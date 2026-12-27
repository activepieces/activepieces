import type { DynamicPropsValue } from '@activepieces/pieces-framework';
import type {
  BlockObjectRequest,
  CommentObjectResponse,
  SearchResponse,
  UpdatePageResponse,
} from '@notionhq/client/build/src/api-endpoints';
import { markdownToBlocks } from '@tryfabric/martian';
import type {
  FormStructure,
  NotionBlockWithChildren,
  NotionBlockWithText,
  NotionDatabase,
  NotionDatabaseStructure,
  NotionDate,
  NotionOption,
  NotionProperty,
  NotionRecord,
  NotionRichText,
} from './types';

function richTextToPlain(rich: unknown): string {
  if (!Array.isArray(rich)) {
    return '';
  }
  return rich
    .map((seg: NotionRichText) => seg?.plain_text ?? seg?.text?.content ?? '')
    .join('')
    .trim();
}

function getPageTitle(
  page: { properties?: Record<string, NotionProperty> } | null | undefined
): string {
  const properties = page?.properties;
  if (!properties || typeof properties !== 'object') {
    return '';
  }
  for (const key of Object.keys(properties)) {
    const prop = properties[key];
    if (prop?.type === 'title') {
      return richTextToPlain(prop.title);
    }
  }
  return '';
}

function getDatabaseTitle(
  database: { title?: unknown } | null | undefined
): string {
  return richTextToPlain(database?.title);
}

function formatDate(d: NotionDate | null | undefined): string | null {
  if (!d?.start) {
    return null;
  }
  return d.end ? `${d.start} → ${d.end}` : d.start;
}

function flattenPropertyValue(
  prop: NotionProperty | null | undefined
): unknown {
  if (!prop || typeof prop !== 'object') {
    return null;
  }
  const type = prop.type;
  switch (type) {
    case 'title':
    case 'rich_text':
      return richTextToPlain(prop[type]);
    case 'select':
    case 'status': {
      return prop[type]?.name ?? null;
    }
    case 'multi_select': {
      return (prop.multi_select ?? []).map((o) => o?.name ?? '').join(', ');
    }
    case 'date':
      return formatDate(prop.date);
    case 'people': {
      return (prop.people ?? []).map((u) => u?.name ?? u?.id ?? '').join(', ');
    }
    case 'created_by':
    case 'last_edited_by': {
      const u = prop[type];
      return u?.name ?? u?.id ?? null;
    }
    case 'created_time':
    case 'last_edited_time':
      return prop[type] ?? null;
    case 'number':
      return prop.number ?? null;
    case 'checkbox':
      return prop.checkbox ?? null;
    case 'url':
    case 'email':
    case 'phone_number':
      return prop[type] ?? null;
    case 'files': {
      return (prop.files ?? []).map((f) => f?.name ?? '').join(', ');
    }
    case 'formula': {
      const f = prop.formula;
      if (!f) {
        return null;
      }
      switch (f.type) {
        case 'string':
          return f.string ?? null;
        case 'number':
          return f.number ?? null;
        case 'boolean':
          return f.boolean ?? null;
        case 'date':
          return formatDate(f.date);
        default:
          return null;
      }
    }
    case 'rollup': {
      const r = prop.rollup;
      if (!r) {
        return null;
      }
      switch (r.type) {
        case 'number':
          return r.number ?? null;
        case 'date':
          return formatDate(r.date);
        case 'array':
          return (r.array ?? [])
            .map((el) => flattenPropertyValue(el))
            .filter((v) => v !== null && v !== '')
            .join(', ');
        default:
          return null;
      }
    }
    case 'relation': {
      const count = (prop.relation ?? []).length;
      return prop.has_more === true ? `${count}+` : count;
    }
    case 'unique_id': {
      const u = prop.unique_id;
      if (!u || u.number === null || u.number === undefined) {
        return null;
      }
      return u.prefix ? `${u.prefix}-${u.number}` : String(u.number);
    }
    case 'verification': {
      return prop.verification?.state ?? null;
    }
    case 'button':
      return null;
    case 'place': {
      const pl = prop.place;
      if (!pl) {
        return null;
      }
      const lat = pl.latitude ?? pl.lat;
      const lon = pl.longitude ?? pl.lon;
      return (
        pl.name ??
        pl.address ??
        (lat != null && lon != null ? `${lat}, ${lon}` : null)
      );
    }
    default:
      return null;
  }
}

function flattenProperties(
  properties: Record<string, NotionProperty> | null | undefined
): Record<string, unknown> {
  if (!properties || typeof properties !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [
      key,
      flattenPropertyValue(value),
    ])
  );
}

function enrichPage<T extends { properties?: Record<string, NotionProperty> }>(
  page: T
): T & { title: string; property_values: Record<string, unknown> } {
  if (!page || typeof page !== 'object') {
    return page as T & {
      title: string;
      property_values: Record<string, unknown>;
    };
  }
  return {
    ...page,
    title: getPageTitle(page),
    property_values: flattenProperties(page.properties),
  };
}

function toRecords({
  results,
}: {
  results: SearchResponse['results'];
}): NotionRecord[] {
  return results as NotionRecord[];
}

function getTitle(item: NotionRecord): string | null {
  const segments =
    item.object === 'database'
      ? item.title
      : Object.values(item.properties ?? {}).find(
          (property) => property.type === 'title'
        )?.title;
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }
  const title = segments
    .map((segment) => segment.plain_text ?? segment.text?.content ?? '')
    .join('');
  return title || 'Untitled';
}

function titleMatches({
  title,
  query,
  exactMatch,
}: {
  title: string | null;
  query: string;
  exactMatch: boolean;
}): boolean {
  if (!title) {
    return false;
  }
  return exactMatch
    ? title.toLowerCase() === query.toLowerCase()
    : title.toLowerCase().includes(query.toLowerCase());
}

function describeItem({ response }: { response: UpdatePageResponse }): {
  title: string;
  url: string | undefined;
} {
  if (!('properties' in response)) {
    return { title: 'Database item', url: undefined };
  }
  const firstProperty = Object.values(response.properties)[0];
  return {
    title:
      firstProperty && 'title' in firstProperty && firstProperty.title
        ? firstProperty.title[0]?.plain_text || 'Untitled item'
        : 'Database item',
    url: response.url,
  };
}

function groupComments({ comments }: { comments: CommentObjectResponse[] }): {
  pageComments: CommentObjectResponse[];
  discussionThreads: Record<string, CommentObjectResponse[]>;
} {
  const discussionThreads: Record<string, CommentObjectResponse[]> = {};
  const pageComments: CommentObjectResponse[] = [];

  comments.forEach((comment) => {
    if (comment.discussion_id) {
      if (!discussionThreads[comment.discussion_id]) {
        discussionThreads[comment.discussion_id] = [];
      }
      discussionThreads[comment.discussion_id].push(comment);
    } else {
      pageComments.push(comment);
    }
  });

  Object.values(discussionThreads).forEach((thread) =>
    thread.sort(byCreatedTime)
  );
  pageComments.sort(byCreatedTime);

  return { pageComments, discussionThreads };
}

function byCreatedTime(
  a: CommentObjectResponse,
  b: CommentObjectResponse
): number {
  return (
    new Date(a.created_time).getTime() - new Date(b.created_time).getTime()
  );
}

function toParagraphBlocks({
  content,
}: {
  content: string | undefined;
}): BlockObjectRequest[] {
  if (!content) {
    return [];
  }
  return [
    {
      object: 'block',
      type: 'paragraph',
      paragraph: { rich_text: [{ type: 'text', text: { content } }] },
    },
  ];
}

function toMarkdownBlocks({
  content,
}: {
  content: string;
}): BlockObjectRequest[] {
  return markdownToBlocks(content) as unknown as BlockObjectRequest[];
}

function describeDatabase({
  database,
}: {
  database: NotionDatabase;
}): NotionDatabaseStructure {
  const formStructure: FormStructure = {
    id: database.id,
    title: database.title?.[0]?.plain_text || '',
    description: database.description?.[0]?.plain_text || '',
    properties: {},
    propertyTypes: {},
    requiredFields: [],
    selectOptions: {},
    statusOptions: {},
    relationConfig: {},
    formulaConfig: {},
    rollupConfig: {},
    numberConfig: {},
  };

  Object.entries(database.properties).forEach(([key, property]) => {
    formStructure.properties[key] = {
      name: property.name || key,
      type: property.type,
      id: property.id,
      description: property.description || '',
    };

    formStructure.propertyTypes[key] = property.type;

    switch (property.type) {
      case 'select':
        if (property.select?.options) {
          formStructure.selectOptions[key] =
            property.select.options.map(toOption);
        }
        break;

      case 'multi_select':
        if (property.multi_select?.options) {
          formStructure.selectOptions[key] =
            property.multi_select.options.map(toOption);
        }
        break;

      case 'status':
        if (property.status) {
          formStructure.statusOptions[key] = {
            options: property.status.options?.map(toOption) || [],
            groups:
              property.status.groups?.map((group) => ({
                ...toOption(group),
                option_ids: group.option_ids || [],
              })) || [],
          };
        }
        break;

      case 'relation':
        if (property.relation) {
          formStructure.relationConfig[key] = {
            database_id: property.relation.database_id,
            synced_property_id: property.relation.synced_property_id,
            synced_property_name: property.relation.synced_property_name,
          };
        }
        break;

      case 'formula':
        if (property.formula) {
          formStructure.formulaConfig[key] = {
            expression: property.formula.expression,
          };
        }
        break;

      case 'rollup':
        if (property.rollup) {
          formStructure.rollupConfig[key] = {
            function: property.rollup.function,
            relation_property_id: property.rollup.relation_property_id,
            relation_property_name: property.rollup.relation_property_name,
            rollup_property_id: property.rollup.rollup_property_id,
            rollup_property_name: property.rollup.rollup_property_name,
          };
        }
        break;

      case 'number':
        if (property.number) {
          formStructure.numberConfig[key] = {
            format: property.number.format,
          };
        }
        break;
    }
  });

  return {
    success: true,
    database,
    formStructure,
    summary: {
      title: formStructure.title || 'Untitled Database',
      totalProperties: Object.keys(formStructure.properties).length,
      propertyTypes: Object.values(formStructure.propertyTypes).reduce(
        (acc: Record<string, number>, type) => {
          acc[type] = (acc[type] || 0) + 1;
          return acc;
        },
        {}
      ),
    },
  };
}

function toOption({ name, color, id }: NotionOption): NotionOption {
  return { name, color, id };
}

const fieldMapping: Record<
  string,
  {
    buildNotionType: (value: DynamicPropsValue[string]) => DynamicPropsValue;
  }
> = {
  checkbox: { buildNotionType: (value) => ({ checkbox: value }) },
  date: {
    buildNotionType: (value) => ({ date: { start: toNotionDate(value) } }),
  },
  email: { buildNotionType: (value) => ({ email: value }) },
  select: { buildNotionType: (value) => ({ select: { name: value } }) },
  multi_select: {
    buildNotionType: (value) => ({
      multi_select: value.map((name: string) => ({ name })),
    }),
  },
  status: { buildNotionType: (value) => ({ status: { name: value } }) },
  number: { buildNotionType: (value) => ({ number: Number(value) }) },
  phone_number: {
    buildNotionType: (value) => ({ phone_number: String(value) }),
  },
  rich_text: {
    buildNotionType: (value) => ({
      rich_text: [{ type: 'text', text: { content: value } }],
    }),
  },
  title: {
    buildNotionType: (value) => ({
      title: [{ type: 'text', text: { content: value } }],
    }),
  },
  url: { buildNotionType: (value) => ({ url: value }) },
  people: {
    buildNotionType: (value) => ({
      people: value.map((id: string) => ({ id })),
    }),
  },
};

function toNotionProperties({
  databaseFields,
  properties,
}: {
  databaseFields: DynamicPropsValue;
  properties: Record<string, { type: string }>;
}): DynamicPropsValue {
  return Object.fromEntries(
    Object.entries(databaseFields).flatMap(([key, value]) => {
      if (isEmptyFieldValue(value)) {
        return [];
      }
      const fieldType = properties[key]?.type;
      const mapping = fieldType ? fieldMapping[fieldType] : undefined;
      if (mapping) {
        return [[key, mapping.buildNotionType(value)]];
      }
      if (value === false) {
        return [];
      }
      if (!fieldType) {
        throw new Error(
          `The column "${key}" is no longer in this database. Reopen the step and map the value again.`
        );
      }
      throw new Error(
        `This step can't fill the column "${key}" (${fieldType}). Reopen the step and clear its value.`
      );
    })
  );
}

function isEmptyFieldValue(value: unknown): boolean {
  return (
    value === '' ||
    value === undefined ||
    value === null ||
    (Array.isArray(value) && value.length === 0)
  );
}

function toActiveFilters({
  filterFields,
  properties,
}: {
  filterFields: DynamicPropsValue;
  properties: Record<string, { type: string }>;
}): ActiveFilter[] {
  return Object.entries(filterFields).flatMap(([key, value]) => {
    if (
      isEmptyFieldValue(value) ||
      value === false ||
      (typeof value === 'string' && value.trim() === '')
    ) {
      return [];
    }
    const type = properties[key]?.type;
    if (!type) {
      throw new Error(
        `The column "${key}" is no longer in this database. Reopen the step and pick the filters again.`
      );
    }
    return [{ key, value, type }];
  });
}

function isCheckedFilter({
  key,
  value,
}: {
  key: string;
  value: unknown;
}): boolean {
  const word =
    typeof value === 'string' ? value.trim().toLowerCase() : String(value);
  if (CHECKED_WORDS.includes(word)) {
    return true;
  }
  if (UNCHECKED_WORDS.includes(word)) {
    return false;
  }
  throw new Error(
    `Checkbox filter "${key}" got ${JSON.stringify(value)}. Use one of: ${[
      ...CHECKED_WORDS,
      ...UNCHECKED_WORDS,
    ].join(', ')}.`
  );
}

function startCheckpoint({
  items,
}: {
  items: CheckpointItem[];
}): NotionCheckpoint {
  if (items.length === 0) {
    return { since: 0, seen: [] };
  }
  const since = Math.max(...items.map((item) => item.time));
  return {
    since,
    seen: [
      ...new Set(
        items.filter((item) => item.time === since).map((item) => item.key)
      ),
    ],
  };
}

function advanceCheckpoint<T extends CheckpointItem>({
  checkpoint,
  items,
}: {
  checkpoint: NotionCheckpoint;
  items: T[];
}): { fresh: T[]; next: NotionCheckpoint } {
  const fresh = items.filter(
    (item) =>
      item.time > checkpoint.since ||
      (item.time === checkpoint.since && !checkpoint.seen.includes(item.key))
  );
  const since = Math.max(checkpoint.since, ...items.map((item) => item.time));
  const carried = since === checkpoint.since ? checkpoint.seen : [];
  const seenNow = items
    .filter((item) => item.time === since)
    .map((item) => item.key);
  return {
    fresh,
    next: { since, seen: [...new Set([...carried, ...seenNow])] },
  };
}

function toNotionDate(value: unknown): unknown {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(value)
    ? value.slice(0, 10)
    : value;
}

function toNameList({ value }: { value: unknown }): string[] {
  return Array.isArray(value)
    ? value.flatMap((name) =>
        typeof name === 'string' && name.trim() !== '' ? [name] : []
      )
    : [];
}

function resolveColumnName({
  name,
  columns,
}: {
  name: string;
  columns: string[];
}): string {
  if (columns.includes(name)) {
    return name;
  }
  const trimmedMatches = columns.filter(
    (column) => column.trim() === name.trim()
  );
  if (trimmedMatches.length === 1) {
    return trimmedMatches[0];
  }
  throw new Error(
    `The column "${name}" is not in this database. Its columns are: ${columns
      .map((column) => `"${column}"`)
      .join(', ')}.`
  );
}

function isEmptyObject(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

function withBlockText({
  blocks,
}: {
  blocks: NotionBlockWithChildren[];
}): NotionBlockWithText[] {
  return blocks.map((block) => ({
    ...block,
    plain_text: getBlockText(block),
    children: block.children
      ? withBlockText({ blocks: block.children })
      : undefined,
  }));
}

function getBlockText(block: NotionBlockWithChildren): string {
  if (!('type' in block)) {
    return '';
  }
  const content: unknown = Object.entries(block).find(
    ([key]) => key === block.type
  )?.[1];
  return content && typeof content === 'object' && 'rich_text' in content
    ? richTextToPlain(content.rich_text)
    : '';
}

export const notionUtils = {
  startCheckpoint,
  advanceCheckpoint,
  toActiveFilters,
  isCheckedFilter,
  toNameList,
  resolveColumnName,
  isEmptyObject,
  toNotionProperties,
  withBlockText,
  richTextToPlain,
  getPageTitle,
  getDatabaseTitle,
  flattenPropertyValue,
  flattenProperties,
  enrichPage,
  toRecords,
  getTitle,
  titleMatches,
  describeItem,
  groupComments,
  toParagraphBlocks,
  toMarkdownBlocks,
  describeDatabase,
};

type ActiveFilter = {
  key: string;
  value: DynamicPropsValue[string];
  type: string;
};

const CHECKED_WORDS = ['true', 'checked', 'yes', 'y', '1', 'on'];
const UNCHECKED_WORDS = ['false', 'unchecked', 'no', 'n', '0', 'off'];

type CheckpointItem = { key: string; time: number };

export type NotionCheckpoint = { since: number; seen: string[] };
