import { Property } from '@activepieces/pieces-framework';
import { switchyAuth } from '../auth';
import { switchyApi } from './client';

export const switchyProps = {
  domain: <R extends boolean>({ description, required }: { description: string; required: R }) =>
    Property.Dropdown<string, R, typeof switchyAuth>({
      auth: switchyAuth,
      displayName: 'Domain',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          token: auth?.secret_text,
          query: DOMAINS_QUERY,
          field: 'domains',
          emptyText: 'No domains found. Add a custom domain in Switchy first.',
          toOption: (domain) => {
            const name = switchyApi.text(domain['name']);
            return name === undefined ? [] : [{ label: name, value: name }];
          },
        }),
    }),
  folder,
  pixels: () =>
    Property.MultiSelectDropdown<string, false, typeof switchyAuth>({
      auth: switchyAuth,
      displayName: 'Retargeting Pixels',
      description: 'The pixels of your Switchy workspace that fire when someone opens the short link. Add pixels in Switchy first.',
      advanced: true,
      required: false,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          token: auth?.secret_text,
          query: PIXEL_OPTIONS_QUERY,
          field: 'pixels',
          emptyText: 'No pixels found. Add a pixel in Switchy first.',
          toOption: (pixel) => {
            const id = switchyApi.text(pixel['id']);
            const label = [pixel['title'], pixel['platform']].flatMap((part) => switchyApi.text(part) ?? []).join(' · ');
            return id === undefined ? [] : [{ label: label.length > 0 ? label : id, value: id }];
          },
        }),
    }),
  linkFields: ({ updating }: { updating: boolean }) => {
    const preview = updating ? 'Leave empty to keep the current one.' : 'Leave empty to let Switchy take it from the destination page.';
    const keep = updating ? ' Leave empty to keep the current one.' : '';
    return {
      title: Property.ShortText({
        displayName: 'Title',
        description: `The title shown when the short link is shared on social networks and in chat apps. ${preview}`,
        required: false,
      }),
      description: Property.LongText({
        displayName: 'Description',
        description: `The text shown under the title when the short link is shared. ${preview}`,
        required: false,
      }),
      image: Property.ShortText({
        displayName: 'Image URL',
        description: `A link to the picture shown when the short link is shared, for example https://example.com/cover.jpg. ${preview}`,
        required: false,
      }),
      tags: Property.Array({
        displayName: 'Tags',
        description: `Words to find and sort the link by in the Switchy dashboard.${updating ? ' Leave empty to keep the current tags.' : ''}`,
        required: false,
      }),
      note: Property.LongText({
        displayName: 'Note',
        description: `A private note. Only people in your Switchy workspace see it.${keep}`,
        required: false,
      }),
      folderId: folder({ description: `The Switchy folder to file the link in.${keep}`, advanced: true }),
      expiresAt: Property.DateTime({
        displayName: 'Expiry Date',
        description: 'The moment the short link stops sending people to the destination. Fill in URL After Expiry too.',
        advanced: true,
        required: false,
      }),
      expiredUrl: Property.ShortText({
        displayName: 'URL After Expiry',
        description: 'The page people are sent to once the Expiry Date has passed. Needed when an Expiry Date is set.',
        advanced: true,
        required: false,
      }),
      password: Property.ShortText({
        displayName: 'Password',
        description: `Visitors must type this password before the short link sends them on. ${
          updating ? 'Leave empty to keep password protection as it is.' : 'Leave empty for a link without a password.'
        }`,
        advanced: true,
        required: false,
      }),
    };
  },
};

function folder({ description, advanced }: { description: string; advanced: boolean }) {
  return Property.Dropdown<number, false, typeof switchyAuth>({
    auth: switchyAuth,
    displayName: 'Folder',
    description,
    advanced,
    required: false,
    refreshers: [],
    options: async ({ auth }) =>
      loadOptions({
        token: auth?.secret_text,
        query: FOLDERS_QUERY,
        field: 'folders',
        emptyText: 'No folders found. Create a folder in Switchy first.',
        toOption: (item) => {
          const id = switchyApi.integer(item['id']);
          return id === undefined ? [] : [{ label: switchyApi.text(item['name']) ?? String(id), value: id }];
        },
      }),
  });
}

async function loadOptions<T>({
  token,
  query,
  field,
  emptyText,
  toOption,
}: {
  token: string | undefined;
  query: string;
  field: string;
  emptyText: string;
  toOption: (item: Record<string, unknown>) => { label: string; value: T }[];
}) {
  if (token === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your account first' };
  }
  try {
    const data = await switchyApi.graphql({ token, query });
    const options = switchyApi.records(data[field]).flatMap(toOption);
    return options.length === 0 ? { options, disabled: false, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder: error instanceof Error ? error.message : 'Switchy could not be reached.',
    };
  }
}

const DOMAINS_QUERY = 'query { domains(where: {removedDate: {_is_null: true}}) { name } }';
const FOLDERS_QUERY = 'query { folders { id name } }';
const PIXEL_OPTIONS_QUERY = 'query { pixels { id title platform } }';
