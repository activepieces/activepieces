import {
  DropdownState,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import { notionAuth } from '../auth';
import { notionApi } from './api';
import { notionClient } from './client';
import type {
  NotionAuthValue,
  NotionDatabaseProperty,
  NotionOption,
  NotionTitledPage,
} from './types';

function databaseId<R extends boolean>({
  required,
  displayName = 'Database',
  description = 'Only databases shared with your integration are listed.',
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
      const databases = await client.search({
        filter: {
          property: 'object',
          value: 'database',
        },
      });
      return {
        placeholder: 'Select a database',
        options: databases.results.flatMap((database) =>
          'title' in database && database.title.length > 0
            ? [
                {
                  label: database.title[0]?.plain_text ?? 'Unknown title',
                  value: database.id,
                },
              ]
            : []
        ),
      };
    },
  });
}

function databaseItemId<R extends boolean>({
  required,
  displayName = 'Database Item',
  description = 'Items in the selected database, listed by title.',
}: PropParams<R>) {
  return Property.Dropdown<string, R, typeof notionAuth>({
    auth: notionAuth,
    displayName,
    description,
    required,
    refreshers: ['database_id'],
    options: async ({ auth, database_id }) => {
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
      });
      return {
        disabled: false,
        options: toTitledPages(results).map((item) => ({
          label:
            Object.values(item.properties)[0].title[0]?.plain_text ??
            'No Title',
          value: item.id,
        })),
      };
    },
  });
}

function archivedDatabaseItemId<R extends boolean>({
  required,
  displayName = 'Archived Item',
  description = 'Archived items in the selected database.',
}: PropParams<R>) {
  return Property.Dropdown<string, R, typeof notionAuth>({
    auth: notionAuth,
    displayName,
    description,
    required,
    refreshers: ['database_id'],
    options: async ({ auth, database_id }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your Notion account first',
        });
      }
      if (!database_id) {
        return disabledOptions({ placeholder: 'Select a database first' });
      }

      try {
        const client = notionClient.create({ auth });
        const { results } = await client.databases.query({
          database_id: String(database_id),
          filter_properties: ['title'],
          archived: true,
        });

        if (results.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: 'No archived items in this database',
          };
        }

        return {
          disabled: false,
          placeholder: 'Select an archived item to restore',
          options: toTitledPages(results).map((item) => {
            const property = Object.values(item.properties)[0];
            const title = property?.title?.[0]?.plain_text || 'Untitled';
            return {
              label: `${title} (archived)`,
              value: item.id,
            };
          }),
        };
      } catch {
        return disabledOptions({
          placeholder:
            'Could not load items. Check the integration has access.',
        });
      }
    },
  });
}

function databaseFields<R extends boolean>({
  required,
  displayName = 'Fields',
  description,
  checkboxAsChoice = false,
}: PropParams<R> & { checkboxAsChoice?: boolean }) {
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
        checkboxAsChoice,
        buildPeopleField: ({ name, options }) =>
          Property.StaticMultiSelectDropdown({
            displayName: name,
            required: false,
            options: { disabled: false, options },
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
        buildPeopleField: ({ name, options }) =>
          Property.StaticDropdown({
            displayName: name,
            required: false,
            options: { disabled: false, options },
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
  checkboxAsChoice = false,
}: {
  auth: NotionAuthValue;
  databaseId: string;
  checkboxAsChoice?: boolean;
  buildPeopleField: (params: {
    name: string;
    options: { label: string; value: string }[];
  }) => DynamicPropsValue[string];
}): Promise<DynamicPropsValue> {
  const fields: DynamicPropsValue = {};
  try {
    const client = notionClient.create({ auth });
    const { properties } = await client.databases.retrieve({
      database_id: databaseId,
    });
    for (const property of Object.values(properties)) {
      if (property.type === 'people') {
        try {
          const { results } = await client.users.list({ page_size: 100 });
          fields[property.name] = buildPeopleField({
            name: property.name,
            options: results.flatMap((user) =>
              user.type === 'person' && user.name !== null
                ? [{ label: user.name, value: user.id }]
                : []
            ),
          });
        } catch {
          continue;
        }
      } else if (property.type === 'checkbox' && checkboxAsChoice) {
        fields[property.name] = Property.StaticDropdown({
          displayName: property.name,
          required: false,
          options: {
            disabled: false,
            options: [
              { label: 'Checked', value: true },
              { label: 'Unchecked', value: false },
            ],
          },
        });
      } else if (property.type in fieldBuilders) {
        fields[property.name] = fieldBuilders[property.type](property);
      }
    }
  } catch {
    return fields;
  }
  return fields;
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
