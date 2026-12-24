import {
  DropdownState,
  DynamicPropsValue,
  Property,
  tryCatch,
} from '@activepieces/pieces-framework';
import { Client, iteratePaginatedAPI } from '@notionhq/client';
import type { ListUsersResponse } from '@notionhq/client/build/src/api-endpoints';
import { notionAuth } from '../auth';
import { notionApi } from './api';
import { notionClient } from './client';
import { notionUtils } from './utils';
import type {
  NotionAuthValue,
  NotionDatabaseProperty,
  NotionOption,
  NotionRecord,
  NotionTitledPage,
} from './types';

function databaseId<R extends boolean>({
  required,
  displayName = 'Database',
  description = 'Only databases shared with your integration are listed. Type to search by title.',
}: PropParams<R>) {
  return Property.Dropdown<string, R, typeof notionAuth>({
    auth: notionAuth,
    displayName,
    required,
    description,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your Notion account first',
        });
      }
      const client = notionClient.create({ auth });
      const databases = searchValue
        ? await notionApi.searchByTitle({
            client,
            query: searchValue,
            objectType: 'database',
            exactMatch: false,
            limit: 100,
          })
        : await listRecentDatabases({ client });
      return {
        placeholder: 'Select a database',
        options: databases.map((database) => ({
          label: notionUtils.getTitle(database) ?? 'Untitled',
          value: database.id,
        })),
      };
    },
  });
}

function databaseItemId<R extends boolean>({
  required,
  displayName = 'Database Item',
  description = 'Items in the selected database, listed by title. Type to search by title.',
}: PropParams<R>) {
  return Property.Dropdown<string, R, typeof notionAuth>({
    auth: notionAuth,
    displayName,
    description,
    required,
    refreshers: ['database_id'],
    refreshOnSearch: true,
    options: async ({ auth, database_id }, { searchValue }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your Notion account first',
        });
      }
      if (!database_id) {
        return disabledOptions({ placeholder: 'Select a database first' });
      }
      const client = notionClient.create({ auth });
      const { results } = await client.databases.query({
        database_id: String(database_id),
        filter_properties: ['title'],
        page_size: 100,
        ...(searchValue
          ? { filter: { property: 'title', title: { contains: searchValue } } }
          : {}),
      });
      return {
        disabled: false,
        options: notionUtils.toRecords({ results }).map((item) => ({
          label: notionUtils.getTitle(item) ?? 'No Title',
          value: item.id,
        })),
      };
    },
  });
}

function archivedDatabaseItemId<R extends boolean>({
  required,
  displayName = 'Archived Item ID',
  description = "ID of the archived item. Map it from the step that archived it, or copy it from the item's link in Notion. Notion doesn't let integrations list archived items.",
}: PropParams<R>) {
  return Property.ShortText({ displayName, description, required });
}

function databaseFields<R extends boolean>({
  required,
  displayName = 'Fields',
  description,
  checkboxAsChoice = false,
}: PropParams<R> & { checkboxAsChoice?: boolean }) {
  const checkboxChoices = checkboxAsChoice
    ? CHECKBOX_UPDATE_CHOICES
    : undefined;
  return Property.DynamicProperties({
    auth: notionAuth,
    displayName,
    description,
    required,
    refreshers: ['database_id'],
    props: async ({ auth, database_id }) => {
      if (!auth || !database_id) {
        return {};
      }
      return await loadDatabaseFields({
        auth,
        databaseId: String(database_id),
        checkboxChoices,
        buildPeopleField: ({ name, options }) =>
          Property.StaticMultiSelectDropdown({
            displayName: name,
            required: false,
            options,
          }),
      });
    },
  });
}

function filterDatabaseFields<R extends boolean>({
  required,
  displayName = 'Fields',
  description,
}: PropParams<R>) {
  return Property.DynamicProperties({
    auth: notionAuth,
    displayName,
    description,
    required,
    refreshers: ['database_id'],
    props: async ({ auth, database_id }) => {
      if (!auth || !database_id) {
        return {};
      }
      return await loadDatabaseFields({
        auth,
        databaseId: String(database_id),
        checkboxChoices: CHECKBOX_FILTER_CHOICES,
        buildPeopleField: ({ name, options }) =>
          Property.StaticDropdown({
            displayName: name,
            required: false,
            options,
          }),
      });
    },
  });
}

function pageId<R extends boolean>({
  required,
  displayName = 'Page',
  description = 'Your 100 most recently edited pages shared with the integration.',
}: PropParams<R>) {
  return Property.Dropdown<string, R, typeof notionAuth>({
    auth: notionAuth,
    displayName,
    required,
    description,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your Notion account first',
        });
      }
      const client = notionClient.create({ auth });
      const pages = await notionApi.listPages({ client });

      return {
        placeholder: 'Select a page',
        options: toTitledPages(pages).map((page) => ({
          label:
            page.properties['Name']?.title[0]?.plain_text ??
            page.properties['title']?.title[0]?.text?.content ??
            'No Title',
          value: page.id,
        })),
      };
    },
  });
}

async function loadDatabaseFields({
  auth,
  databaseId,
  buildPeopleField,
  checkboxChoices,
}: {
  auth: NotionAuthValue;
  databaseId: string;
  checkboxChoices?: { label: string; value: boolean | string }[];
  buildPeopleField: (params: {
    name: string;
    options: DropdownState<string>;
  }) => DynamicPropsValue[string];
}): Promise<DynamicPropsValue> {
  const fields: DynamicPropsValue = {};
  const client = notionClient.create({ auth });
  const { properties } = await client.databases.retrieve({
    database_id: databaseId,
  });
  const peopleOptions = Object.values(properties).some(
    (property) => property.type === 'people'
  )
    ? await loadPeopleOptions({ client })
    : undefined;
  for (const property of Object.values(properties)) {
    if (property.type === 'people' && peopleOptions) {
      fields[property.name] = buildPeopleField({
        name: property.name,
        options: peopleOptions,
      });
    } else if (property.type === 'checkbox' && checkboxChoices) {
      fields[property.name] = Property.StaticDropdown({
        displayName: property.name,
        required: false,
        options: {
          disabled: false,
          options: checkboxChoices,
        },
      });
    } else if (property.type in fieldBuilders) {
      fields[property.name] = fieldBuilders[property.type](property);
    }
  }
  return fields;
}

async function listRecentDatabases({
  client,
}: {
  client: Client;
}): Promise<NotionRecord[]> {
  const { results } = await client.search({
    filter: { property: 'object', value: 'database' },
    sort: { direction: 'descending', timestamp: 'last_edited_time' },
    page_size: 100,
  });
  return notionUtils.toRecords({ results });
}

async function loadPeopleOptions({
  client,
}: {
  client: Client;
}): Promise<DropdownState<string> | undefined> {
  const { data } = await tryCatch(() => listUsers({ client }));
  if (!data) {
    return undefined;
  }
  return {
    disabled: false,
    options: data.users.flatMap((user) =>
      user.type === 'person' && user.name !== null
        ? [{ label: user.name, value: user.id }]
        : []
    ),
    placeholder: data.hasMore
      ? `Showing the first ${MAX_PEOPLE_OPTIONS.toLocaleString(
          'en-US'
        )} users; map a user ID for anyone else.`
      : undefined,
  };
}

async function listUsers({
  client,
}: {
  client: Client;
}): Promise<{ users: ListUsersResponse['results']; hasMore: boolean }> {
  const users: ListUsersResponse['results'] = [];
  for await (const user of iteratePaginatedAPI(client.users.list, {})) {
    if (users.length === MAX_PEOPLE_OPTIONS) {
      return { users, hasMore: true };
    }
    users.push(user);
  }
  return { users, hasMore: false };
}

function toTitledPages(results: { id: string }[]): NotionTitledPage[] {
  return results as NotionTitledPage[];
}

function toNameOptions(options: NotionOption[] | undefined) {
  return {
    disabled: false,
    options: (options ?? []).map((option) => ({
      label: option.name,
      value: option.name,
    })),
  };
}

function disabledOptions({
  placeholder,
}: {
  placeholder: string;
}): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

const MAX_PEOPLE_OPTIONS = 1000;

const CHECKBOX_UPDATE_CHOICES = [
  { label: 'Checked', value: true },
  { label: 'Unchecked', value: false },
];

const CHECKBOX_FILTER_CHOICES = [
  { label: 'Checked', value: 'checked' },
  { label: 'Unchecked', value: 'unchecked' },
];

const fieldBuilders: Record<
  string,
  (property: NotionDatabaseProperty) => DynamicPropsValue[string]
> = {
  checkbox: ({ name }) =>
    Property.Checkbox({ displayName: name, required: false }),
  date: ({ name }) => Property.DateTime({ displayName: name, required: false }),
  email: ({ name }) =>
    Property.ShortText({ displayName: name, required: false }),
  select: ({ name, select }) =>
    Property.StaticDropdown({
      displayName: name,
      required: false,
      options: toNameOptions(select?.options),
    }),
  multi_select: ({ name, multi_select }) =>
    Property.StaticMultiSelectDropdown({
      displayName: name,
      required: false,
      options: toNameOptions(multi_select?.options),
    }),
  status: ({ name, status }) =>
    Property.StaticDropdown({
      displayName: name,
      required: false,
      options: toNameOptions(status?.options),
    }),
  number: ({ name }) => Property.Number({ displayName: name, required: false }),
  phone_number: ({ name }) =>
    Property.ShortText({ displayName: name, required: false }),
  rich_text: ({ name }) =>
    Property.LongText({ displayName: name, required: false }),
  title: ({ name }) =>
    Property.ShortText({ displayName: name, required: false }),
  url: ({ name }) => Property.ShortText({ displayName: name, required: false }),
};

export const notionProps = {
  databaseId,
  databaseItemId,
  archivedDatabaseItemId,
  databaseFields,
  filterDatabaseFields,
  pageId,
};

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
