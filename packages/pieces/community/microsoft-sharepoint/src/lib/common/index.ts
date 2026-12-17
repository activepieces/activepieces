import { microsoftSharePointAuth } from '../auth';
import {
  DropdownOption,
  DynamicPropsValue,
  OAuth2PropertyValue,
  PiecePropValueSchema,
  Property,
} from '@activepieces/pieces-framework';
import { getGraphBaseUrl } from './microsoft-cloud';
import { microsoftSharePointClient } from './client';
import type { GraphPage } from './types';
import { Client, PageCollection } from '@microsoft/microsoft-graph-client';
import {
  Site,
  Drive,
  List,
  ListItem,
  ColumnDefinition,
  DriveItem,
} from '@microsoft/microsoft-graph-types';


const createDriveDropdown = (params: {
  displayName: string;
  refreshers: string[];
}) =>
  Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName: params.displayName,
    required: true,
    refreshers: params.refreshers,
    options: async ({ auth, ...props }) => {
      const siteId = props[params.refreshers[0]];

      if (!auth || !siteId) {
        return {
          disabled: true,
          placeholder: 'Please select a site first.',
          options: [],
        };
      }
      const authValue = auth as PiecePropValueSchema<
        typeof microsoftSharePointAuth
      >;
      const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(authValue.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });

      const options: DropdownOption<string>[] = [];
      let response: PageCollection = await client
        .api(`/sites/${siteId}/drives`)
        .select('id,name')
        .get();

      while (response.value.length > 0) {
        for (const drive of response.value as Drive[]) {
          options.push({ label: drive.name!, value: drive.id! });
        }
        if (response['@odata.nextLink']) {
          response = await client.api(response['@odata.nextLink']).get();
        } else {
          break;
        }
      }

      return {
        disabled: false,
        options,
      };
    },
  });

export const microsoftSharePointCommon = {
  siteId: Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName: 'Site',
    required: true,
    refreshers: [],
    refreshOnSearch: true,
    options: async ({ auth }, { searchValue }) => {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Please connect your account first.',
          options: [],
        };
      }
      const options = await collectOptions<Site>({
        client: microsoftSharePointClient.create({ auth }),
        url: `/sites?search=${encodeURIComponent(searchValue || '*')}&$select=displayName,id,name`,
        toOption: (site) =>
          site.id ? { label: site.displayName ?? site.name ?? site.id, value: site.id } : null,
      });
      return {
        disabled: false,
        options: searchValue
          ? options.filter((option) => matchesSearch({ label: option.label, searchValue }))
          : options,
      };
    },
  }),


  driveId: createDriveDropdown({
    displayName: 'Document Library',
    refreshers: ['siteId'],
  }),

 
  createDriveDropdown,

  itemId: Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName: 'Source File or Folder',
    description: 'Only items at the top level of the library are listed.',
    required: true,
    refreshers: ['siteId', 'driveId'],
    options: async ({ auth, siteId, driveId }) => {
      if (!auth || !siteId || !driveId) {
        return {
          disabled: true,
          placeholder: 'Please select a site and library first.',
          options: [],
        };
      }
      const authValue = auth as PiecePropValueSchema<
        typeof microsoftSharePointAuth
      >;
      const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(authValue.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });

      const options: DropdownOption<string>[] = [];
      let response: PageCollection = await client
        .api(
          `/sites/${siteId}/drives/${driveId}/root/children?$select=id,name,folder,file`
        )
        .get();

      while (response.value.length > 0) {
        for (const item of response.value as DriveItem[]) {
          const prefix = item.folder ? '[Folder] ' : '[File] ';
          options.push({
            label: prefix + item.name!,
            value: item.id!,
          });
        }
        if (response['@odata.nextLink']) {
          response = await client.api(response['@odata.nextLink']).get();
        } else {
          break;
        }
      }
      return { disabled: false, options };
    },
  }),


  destinationFolderId: createFolderDropdown({
    displayName: 'Destination Folder',
    description: 'Leave empty to copy to the top level of the library.',
    required: false,
    includeRoot: false,
    siteKey: 'destination_site_id',
    driveKey: 'destination_drive_id',
  }),

  createFolderDropdown,

  listId: Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName: 'List',
    required: true,
    refreshers: ['siteId'],
    options: async ({ auth, siteId }) => {
      if (!auth || !siteId) {
        return {
          disabled: true,
          placeholder: 'Please select a site first.',
          options: [],
        };
      }
      const authValue = auth as PiecePropValueSchema<
        typeof microsoftSharePointAuth
      >;
      const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(authValue.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });
      const options: DropdownOption<string>[] = [];
      let response: PageCollection = await client
        .api(`/sites/${siteId}/lists`)
        .select('displayName,id')
        .get();
      while (response.value.length > 0) {
        for (const list of response.value as List[]) {
          options.push({ label: list.displayName!, value: list.id! });
        }
        if (response['@odata.nextLink']) {
          response = await client.api(response['@odata.nextLink']).get();
        } else {
          break;
        }
      }
      return {
        disabled: false,
        options,
      };
    },
  }),

  listColumns: buildListColumnsProperty({ forUpdate: false }),
  listColumnsForUpdate: buildListColumnsProperty({ forUpdate: true }),

  listItemId: Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName: 'List Item',
    required: true,
    refreshers: ['siteId', 'listId'],
    options: async ({ auth, siteId, listId }) => {
      if (!auth || !siteId || !listId) {
        return {
          disabled: true,
          placeholder: 'Please select a site and list first.',
          options: [],
        };
      }
      const authValue = auth as PiecePropValueSchema<
        typeof microsoftSharePointAuth
      >;
      const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(authValue.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });
      const options: DropdownOption<string>[] = [];
      let response: PageCollection = await client
        .api(
          `/sites/${siteId}/lists/${listId}/items?$select=id&$expand=fields($select=Title)`
        )
        .get();
      while (response.value.length > 0) {
        for (const item of response.value as ListItem[]) {
          options.push({
            label: (item.fields as any).Title ?? `Item ${item.id}`,
            value: item.id!,
          });
        }
        if (response['@odata.nextLink']) {
          response = await client.api(response['@odata.nextLink']).get();
        } else {
          break;
        }
      }
      return {
        disabled: false,
        options,
      };
    },
  }),

  pageId: Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName: 'Page',
    required: true,
    refreshers: ['siteId'],
    options: async ({ auth, siteId }) => {
      if (!auth || !siteId) {
        return {
          disabled: true,
          placeholder: 'Please select a site first.',
          options: [],
        };
      }
      const authValue = auth as PiecePropValueSchema<
        typeof microsoftSharePointAuth
      >;
      const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(authValue.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });
      const options: DropdownOption<string>[] = [];
      let response: PageCollection = await client
        .api(`/sites/${siteId}/pages?$select=id,title`)
        .get();
      while (response.value.length > 0) {
        for (const page of response.value as any[]) {
          options.push({
            label: page.title ?? `Page ${page.id}`,
            value: page.id!,
          });
        }
        if (response['@odata.nextLink']) {
          response = await client.api(response['@odata.nextLink']).get();
        } else {
          break;
        }
      }
      return {
        disabled: false,
        options,
      };
    },
  }),
};

function createFolderDropdown<R extends boolean>({
  displayName,
  description,
  required,
  includeRoot,
  siteKey = 'siteId',
  driveKey = 'driveId',
}: {
  displayName: string;
  description: string;
  required: R;
  includeRoot: boolean;
  siteKey?: string;
  driveKey?: string;
}) {
  return Property.Dropdown({
    auth: microsoftSharePointAuth,
    displayName,
    description,
    required,
    refreshers: [siteKey, driveKey],
    refreshOnSearch: true,
    options: async ({ auth, ...props }, { searchValue }) => {
      const siteId = props[siteKey];
      const driveId = props[driveKey];
      if (!auth || !siteId || typeof driveId !== 'string' || driveId === '') {
        return {
          disabled: true,
          placeholder: 'Please select a site and library first.',
          options: [],
        };
      }
      const client = microsoftSharePointClient.create({ auth });
      const folders = searchValue
        ? await searchFolders({ client, driveId, searchValue })
        : await listFoldersBreadthFirst({ client, driveId });
      const rootOption = [{ label: 'Root Folder', value: 'root' }].filter(
        (option) => includeRoot && (!searchValue || matchesSearch({ label: option.label, searchValue }))
      );
      return {
        disabled: false,
        options: [...rootOption, ...folders],
      };
    },
  });
}

async function collectOptions<T>({
  client,
  url,
  toOption,
}: {
  client: Client;
  url: string;
  toOption: (item: T) => DropdownOption<string> | null;
}): Promise<DropdownOption<string>[]> {
  const options: DropdownOption<string>[] = [];
  let next: string | undefined = url;
  let requests = 0;
  while (next && options.length < MAX_DROPDOWN_OPTIONS && requests < MAX_DROPDOWN_REQUESTS) {
    const page: GraphPage<T> = await client.api(next).get();
    requests++;
    for (const item of page.value) {
      const option = toOption(item);
      if (option) {
        options.push(option);
      }
    }
    next = page['@odata.nextLink'];
  }
  return options.slice(0, MAX_DROPDOWN_OPTIONS);
}

async function listFoldersBreadthFirst({
  client,
  driveId,
}: {
  client: Client;
  driveId: string;
}): Promise<DropdownOption<string>[]> {
  const folders: DropdownOption<string>[] = [];
  const queue: { id: string; path: string }[] = [{ id: 'root', path: '' }];
  let requests = 0;
  while (queue.length > 0 && folders.length < MAX_DROPDOWN_OPTIONS && requests < MAX_DROPDOWN_REQUESTS) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    let next: string | undefined = `/drives/${driveId}/items/${current.id}/children?$select=id,name,folder&$top=999`;
    while (next && folders.length < MAX_DROPDOWN_OPTIONS && requests < MAX_DROPDOWN_REQUESTS) {
      const page: GraphPage<DriveItem> = await client.api(next).get();
      requests++;
      for (const item of page.value) {
        if (!item.folder || !item.id || !item.name) {
          continue;
        }
        const path = current.path ? `${current.path}/${item.name}` : item.name;
        folders.push({ label: path, value: item.id });
        if ((item.folder.childCount ?? 0) > 0) {
          queue.push({ id: item.id, path });
        }
      }
      next = page['@odata.nextLink'];
    }
  }
  return folders.slice(0, MAX_DROPDOWN_OPTIONS).sort((a, b) => a.label.localeCompare(b.label));
}

async function searchFolders({
  client,
  driveId,
  searchValue,
}: {
  client: Client;
  driveId: string;
  searchValue: string;
}): Promise<DropdownOption<string>[]> {
  const drive: Drive = await client.api(`/drives/${driveId}`).select('webUrl').get();
  const found = await collectOptions<DriveItem>({
    client,
    url: `/drives/${driveId}/root/search(q=${odataString({ value: searchValue })})?$select=id,name,folder,webUrl&$top=999`,
    toOption: (item) =>
      item.folder && item.id && item.name
        ? { label: pathInDrive({ item, driveWebUrl: drive.webUrl }), value: item.id }
        : null,
  });
  return found.filter((option) => matchesSearch({ label: option.label, searchValue }));
}

function matchesSearch({ label, searchValue }: { label: string; searchValue: string }): boolean {
  const text = label.toLowerCase();
  return searchValue
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length > 0)
    .every((term) => text.includes(term));
}

function pathInDrive({ item, driveWebUrl }: { item: DriveItem; driveWebUrl: string | null | undefined }): string {
  const prefix = `${driveWebUrl}/`;
  return driveWebUrl && item.webUrl?.startsWith(prefix)
    ? decodeURIComponent(item.webUrl.slice(prefix.length))
    : item.name ?? '';
}

function odataString({ value }: { value: string }): string {
  return `'${encodeURIComponent(value.replace(/'/g, "''"))}'`;
}

function buildListColumnsProperty({ forUpdate }: { forUpdate: boolean }) {
  return Property.DynamicProperties({
    auth: microsoftSharePointAuth,
    displayName: 'List Columns',
    refreshers: ['siteId', 'listId'],
    required: true,
    props: async ({ auth, siteId, listId }) => {
      if (!auth || !siteId || !listId) return {};
      const fields: DynamicPropsValue = {};
      const authValue = auth as PiecePropValueSchema<
        typeof microsoftSharePointAuth
      >;
      const cloud = (authValue as OAuth2PropertyValue).props?.['cloud'] as string | undefined;
      const client = Client.initWithMiddleware({
        authProvider: {
          getAccessToken: () => Promise.resolve(authValue.access_token),
        },
        baseUrl: getGraphBaseUrl(cloud),
      });
      const columns: ColumnDefinition[] = [];
      let response: PageCollection = await client
        .api(`/sites/${siteId}/lists/${listId}/columns`)
        .get();
      while (response.value.length > 0) {
        for (const column of response.value as ColumnDefinition[]) {
          if (!column.readOnly) {
            columns.push(column);
          }
        }
        if (response['@odata.nextLink']) {
          response = await client.api(response['@odata.nextLink']).get();
        } else {
          break;
        }
      }
      for (const column of columns) {
        const params = {
          displayName: column.displayName!,
          description: column.description ?? '',
          required: false,
        };
        if (column.boolean) {
          fields[column.name!] = forUpdate
            ? Property.StaticDropdown({
                ...params,
                options: {
                  disabled: false,
                  options: [
                    { label: 'Yes', value: true },
                    { label: 'No', value: false },
                  ],
                },
              })
            : Property.Checkbox(params);
        } else if (column.text) {
          fields[column.name!] = Property.LongText(params);
        } else if (column.dateTime) {
          fields[column.name!] = Property.DateTime(params);
        } else if (column.choice) {
          if (column.choice.displayAs === 'checkBoxes') {
            fields[column.name!] = Property.StaticMultiSelectDropdown({
              ...params,
              options: {
                disabled: false,
                options: column.choice?.choices
                  ? column.choice.choices.map((choice: string) => ({
                      label: choice,
                      value: choice,
                    }))
                  : [],
              },
            });
          } else {
            fields[column.name!] = Property.StaticDropdown({
              ...params,
              options: {
                disabled: false,
                options: column.choice?.choices
                  ? column.choice.choices.map((choice: string) => ({
                      label: choice,
                      value: choice,
                    }))
                  : [],
              },
            });
          }
        } else if (column.number) {
          fields[column.name!] = Property.Number(params);
        } else if (column.currency) {
          fields[column.name!] = Property.Number(params);
        }
      }
      return fields;
    },
  });
}

const MAX_DROPDOWN_OPTIONS = 1000;
const MAX_DROPDOWN_REQUESTS = 25;
