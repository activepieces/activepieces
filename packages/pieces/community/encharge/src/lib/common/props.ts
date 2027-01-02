import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from './client';

export const enchargeProps = {
  identifierType: () =>
    Property.StaticDropdown({
      displayName: 'Find Person By',
      description: 'How to tell Encharge which person you mean.',
      required: true,
      defaultValue: 'email',
      options: {
        options: [
          { label: 'Email', value: 'email' },
          { label: 'User ID (your own ID for the person)', value: 'userId' },
          { label: 'Encharge ID', value: 'id' },
        ],
      },
    }),
  identifier: () =>
    Property.ShortText({
      displayName: 'Email or ID',
      description:
        'The email address, User ID or Encharge ID of the person, matching Find Person By. The Encharge ID is the long code at the end of the address of the person page in Encharge.',
      required: true,
    }),
  segment: () =>
    Property.Dropdown({
      auth: enchargeAuth,
      displayName: 'Segment',
      description: 'The segment whose people to list.',
      required: true,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.props.apiKey,
          path: '/segments',
          listKey: 'segments',
          emptyText: 'No segments found. Create one under People in Encharge first.',
          toOption: (segment) => labelled({ id: segment['id'], label: segment['name'] }),
        }),
    }),
  tag: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: enchargeAuth,
      displayName: 'Tag',
      description,
      required: true,
      refreshers: [],
      options: async ({ auth }) => tagOptions(auth?.props.apiKey),
    }),
  tags: ({ description }: { description: string }) =>
    Property.MultiSelectDropdown({
      auth: enchargeAuth,
      displayName: 'Tags',
      description,
      required: false,
      refreshers: [],
      options: async ({ auth }) => tagOptions(auth?.props.apiKey),
    }),
  newTags: () =>
    Property.ShortText({
      displayName: 'New Tags',
      description: 'Tags that are not in the Tags list yet, separated by commas. Encharge creates them.',
      required: false,
    }),
  sortField: () =>
    Property.Dropdown({
      auth: enchargeAuth,
      displayName: 'Sort By',
      description: 'The person field to sort the list by. Leave empty for the order Encharge chooses.',
      required: false,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          apiKey: auth?.props.apiKey,
          path: '/fields',
          listKey: 'items',
          emptyText: 'No person fields found.',
          toOption: (field) =>
            labelled({ id: field['name'], label: field['title'] ?? readable(enchargeApi.text(field['name']) ?? '') }),
        }),
    }),
  personFields: () =>
    Property.DynamicProperties({
      auth: enchargeAuth,
      displayName: 'Other Fields',
      description: 'The other person fields of your Encharge account. A field left empty is not changed.',
      required: false,
      refreshers: [],
      props: async ({ auth }) => fieldInputs(auth?.props.apiKey),
    }),
};

function tagOptions(apiKey: string | undefined) {
  return loadOptions({
    apiKey,
    path: '/tags-management',
    listKey: 'tags',
    emptyText: 'No tags found in Encharge yet.',
    toOption: (tag) => labelled({ id: tag['tag'], label: tag['tag'] }),
  });
}

async function loadOptions({
  apiKey,
  path,
  listKey,
  emptyText,
  toOption,
}: {
  apiKey: string | undefined;
  path: string;
  listKey: string;
  emptyText: string;
  toOption: (item: Record<string, unknown>) => { label: string; value: string }[];
}) {
  if (apiKey === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your Encharge account first' };
  }
  try {
    const body = await enchargeApi.call({ apiKey, method: HttpMethod.GET, path });
    const options = enchargeApi.records(enchargeApi.isRecord(body) ? body[listKey] : undefined).flatMap(toOption);
    return options.length === 0 ? { options, disabled: false, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder: error instanceof Error ? error.message : 'Encharge could not be reached.',
    };
  }
}

async function fieldInputs(apiKey: string | undefined) {
  if (apiKey === undefined) {
    return { notice: Property.MarkDown({ value: 'Connect your Encharge account to see its person fields.' }) };
  }
  try {
    const body = await enchargeApi.call({ apiKey, method: HttpMethod.GET, path: '/fields' });
    const fields = enchargeApi.records(enchargeApi.isRecord(body) ? body['items'] : undefined);
    return Object.fromEntries(
      [...fields.filter(isFirstClass), ...fields.filter((field) => !isFirstClass(field))].flatMap((field) => {
        const name = enchargeApi.text(field['name']);
        return name === undefined || FIXED_FIELDS.includes(name) || field['readOnly'] === true || field['array'] === true
          ? []
          : [[name, fieldInput({ name, field })]];
      })
    );
  } catch (error) {
    return {
      notice: Property.MarkDown({
        value: `The person fields could not be loaded. ${error instanceof Error ? error.message : 'Encharge could not be reached.'}`,
      }),
    };
  }
}

function fieldInput({ name, field }: { name: string; field: Record<string, unknown> }) {
  const base = {
    displayName: enchargeApi.text(field['title']) ?? readable(name),
    description: enchargeApi.text(field['tooltip']),
    required: false,
  } as const;
  if (field['type'] === 'number' || field['type'] === 'integer') {
    return Property.Number(base);
  }
  if (field['type'] === 'boolean') {
    return Property.StaticDropdown({
      ...base,
      options: {
        options: [
          { label: 'Yes', value: true },
          { label: 'No', value: false },
        ],
      },
    });
  }
  if (field['format'] === 'date' || field['format'] === 'date-time') {
    return Property.DateTime(base);
  }
  return Property.ShortText(base);
}

function isFirstClass(field: Record<string, unknown>): boolean {
  return field['firstClassField'] === true;
}

function readable(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}

function labelled({ id, label }: { id: unknown; label: unknown }): { label: string; value: string }[] {
  const value = enchargeApi.text(id);
  return value === undefined ? [] : [{ label: enchargeApi.text(label) ?? value, value }];
}

const FIXED_FIELDS = ['id', 'email', 'userId', 'firstName', 'lastName', 'tags'];
