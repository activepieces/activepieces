import { Property } from '@activepieces/pieces-framework';
import { biginApiService, getBiginConnection, isObject } from './request';
import { handleDropdownError, handleDropdownFailure } from './helpers';
import {
  BIGIN_MAX_REQUESTED_FIELDS,
  BIGIN_RECORD_MODULES,
  BIGIN_TRUNCATED_ID_PLACEHOLDER,
  BIGIN_TRUNCATED_MULTI_PLACEHOLDER,
} from './constants';
import { biginRecords } from './records';
import { moduleFields } from './module-fields';
import { recordChanges } from './record-changes';
import { biginAuth } from '../auth';

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function userLabel(user: Record<string, unknown>): string {
  const full = str(user['full_name']).trim();
  if (full !== '') return full;
  const parts = [str(user['first_name']), str(user['last_name'])].filter((p) => p.trim() !== '').join(' ');
  return parts || str(user['email']) || str(user['id']);
}

export function contactLabel(record: Record<string, unknown>): string {
  return `${str(record['First_Name'])} ${str(record['Last_Name'])}`.trim() || str(record['id']);
}

function toObjects(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

async function loadAllUsers({ accessToken, apiDomain }: { accessToken: string; apiDomain: string }) {
  const users: Record<string, unknown>[] = [];
  for (let page = 1; page <= 5; page++) {
    const response = await biginApiService.fetchUsers(accessToken, apiDomain, { page, per_page: 200 });
    const body = isObject(response) ? response : {};
    users.push(...toObjects(body['users']));
    const info = isObject(body['info']) ? body['info'] : {};
    if (info['more_records'] !== true) break;
  }
  return users;
}

function findPipelineField({ layout, apiName, label }: { layout: Record<string, unknown>; apiName: string; label: string }) {
  for (const section of toObjects(layout['sections'])) {
    for (const field of toObjects(section['fields'])) {
      if (field['api_name'] === apiName || field['field_label'] === label) return field;
    }
  }
  return undefined;
}

export function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string') return isObject(value) ? value : {};
  try {
    const parsed: unknown = JSON.parse(value);
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function loadUserOptions(auth: BiginAuthValue): Promise<{ label: string; value: string }[]> {
  const users = await loadAllUsers(getBiginConnection(auth));
  return users.map((user) => ({ label: userLabel(user), value: str(user['id']) }));
}

export async function loadCompanyOptions(auth: BiginAuthValue): Promise<{ label: string; value: string }[]> {
  const { options } = await listCompanyOptions(auth);
  return options;
}

async function listCompanyOptions(auth: BiginAuthValue) {
  const { records, truncated } = await biginRecords.listAll({
    connection: getBiginConnection(auth),
    module: 'Accounts',
    fields: 'Account_Name',
  });
  return {
    options: records.map((a) => ({ label: str(a['Account_Name']) || str(a['id']), value: str(a['id']) })),
    truncated,
  };
}

export async function loadRecordForEdit({
  auth,
  module,
  selected,
}: {
  auth: BiginAuthValue;
  module: string;
  selected: unknown;
}): Promise<Record<string, unknown>> {
  const picked = recordChanges.parseSelection(selected);
  if (!recordChanges.isSnapshot(selected)) return {};
  const record = await biginRecords.get({ connection: getBiginConnection(auth), module, id: picked.id });
  return { ...record, ...picked };
}

export function isRecordId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

export function usersDropdown({
  description = 'Bigin user who will own the record',
  advanced,
}: { description?: string; advanced?: boolean } = {}) {
  return Property.Dropdown({
    auth: biginAuth,
    displayName: 'Owner',
    description,
    advanced,
    required: false,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      try {
        const options = await loadUserOptions(auth);
        if (options.length === 0) return handleDropdownError('No users found');
        return { disabled: false, options };
      } catch (error) {
        return handleDropdownFailure({ things: 'users', error });
      }
    },
  });
}

export function companyDropdown({
  description = 'Company the record is linked to',
  advanced,
}: { description?: string; advanced?: boolean } = {}) {
  return Property.Dropdown({
    auth: biginAuth,
    displayName: 'Company',
    description,
    advanced,
    required: false,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      try {
        const { options, truncated } = await listCompanyOptions(auth);
        if (options.length === 0) {
          return { disabled: false, options, placeholder: 'No companies found. Add one in Bigin first.' };
        }
        return { disabled: false, options, placeholder: truncated ? BIGIN_TRUNCATED_ID_PLACEHOLDER : undefined };
      } catch (error) {
        return handleDropdownFailure({ things: 'companies', error });
      }
    },
  });
}

export function contactsDropdown({ description = 'Contact the record is linked to' }: { description?: string } = {}) {
  return Property.Dropdown({
    auth: biginAuth,
    displayName: 'Contact',
    description,
    required: false,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      try {
        const { records, truncated } = await biginRecords.listAll({
          connection: getBiginConnection(auth),
          module: 'Contacts',
          fields: 'First_Name,Last_Name',
        });
        if (records.length === 0) {
          return { disabled: false, options: [], placeholder: 'No contacts found. Add one in Bigin first.' };
        }
        return {
          disabled: false,
          options: records.map((a) => ({ label: contactLabel(a), value: str(a['id']) })),
          placeholder: truncated ? BIGIN_TRUNCATED_ID_PLACEHOLDER : undefined,
        };
      } catch (error) {
        return handleDropdownFailure({ things: 'contacts', error });
      }
    },
  });
}

export const multiContactsDropdown = Property.MultiSelectDropdown({
  auth: biginAuth,
  displayName: 'Secondary Contacts',
  description: 'Other contacts linked to the deal',
  required: false,
  refreshers: ['auth'],
  options: async ({ auth }) => {
    if (!auth) return handleDropdownError('Please connect your account first');
    try {
      const { records, truncated } = await biginRecords.listAll({
        connection: getBiginConnection(auth),
        module: 'Contacts',
        fields: 'First_Name,Last_Name',
      });
      if (records.length === 0) {
        return { disabled: false, options: [], placeholder: 'No contacts found. Add one in Bigin first.' };
      }
      return {
        disabled: false,
        options: records.map((a) => ({ label: contactLabel(a), value: str(a['id']) })),
        placeholder: truncated ? BIGIN_TRUNCATED_MULTI_PLACEHOLDER : undefined,
      };
    } catch (error) {
      return handleDropdownFailure({ things: 'contacts', error });
    }
  },
});

export function recordToUpdateDropdown({
  displayName,
  description,
  module,
  fields,
  toLabel,
  emptyMessage,
}: {
  displayName: string;
  description?: string;
  module: string;
  fields: string;
  toLabel: (record: Record<string, unknown>) => string;
  emptyMessage: string;
}) {
  return Property.Dropdown({
    auth: biginAuth,
    displayName,
    description,
    required: true,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      try {
        const connection = getBiginConnection(auth);
        const fieldsResp = await biginApiService.fetchModuleFields(connection.accessToken, connection.apiDomain, module);
        const requested = [...new Set([...fields.split(','), ...moduleFields.editableFieldNames({ response: fieldsResp })])]
          .slice(0, BIGIN_MAX_REQUESTED_FIELDS)
          .join(',');
        const { records, truncated } = await biginRecords.listAll({ connection, module, fields: requested });
        if (records.length === 0) {
          return { disabled: false, options: [], placeholder: emptyMessage };
        }
        return {
          disabled: false,
          options: records.map((record) => ({
            label: toLabel(record) || str(record['id']),
            value: JSON.stringify(record),
          })),
          placeholder: truncated ? BIGIN_TRUNCATED_ID_PLACEHOLDER : undefined,
        };
      } catch (error) {
        return handleDropdownFailure({ things: 'records', error });
      }
    },
  });
}

export function relatedRecordDropdown() {
  return Property.Dropdown({
    auth: biginAuth,
    displayName: 'Related Record',
    description: 'Pick a record type above to load the list',
    required: false,
    refreshers: ['auth', 'relatedModule'],
    options: async ({ auth, relatedModule }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      const source = relatedRecordSource(relatedModule);
      if (!source) return handleDropdownError('Please select a record type first');
      try {
        const { records, truncated } = await biginRecords.listAll({
          connection: getBiginConnection(auth),
          module: source.module,
          fields: source.fields,
        });
        if (records.length === 0) {
          return { disabled: false, options: [], placeholder: 'No records found' };
        }
        return {
          disabled: false,
          options: records.map((record) => ({
            label: source.toLabel(record) || str(record['id']),
            value: str(record['id']),
          })),
          placeholder: truncated ? BIGIN_TRUNCATED_ID_PLACEHOLDER : undefined,
        };
      } catch (error) {
        return handleDropdownFailure({ things: 'records', error });
      }
    },
  });
}

export const layoutsDropdown = ({
  displayName,
  description,
  module,
}: {
  displayName: string;
  description: string;
  module: string;
}) =>
  Property.Dropdown({
    auth: biginAuth,
    displayName,
    description,
    required: false,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      try {
        const { accessToken, apiDomain } = getBiginConnection(auth);
        const resp = await biginApiService.fetchLayouts(accessToken, apiDomain, module);
        const layouts = toObjects(isObject(resp) ? resp['layouts'] : undefined);
        return {
          disabled: false,
          options: layouts.map((a) => ({ label: str(a['name']), value: JSON.stringify(a) })),
        };
      } catch (error) {
        return handleDropdownFailure({ things: 'layouts', error });
      }
    },
  });

export const productsDropdown = Property.MultiSelectDropdown({
  auth: biginAuth,
  displayName: 'Associated Products',
  description: 'Products linked to the deal',
  required: false,
  refreshers: ['auth'],
  options: async ({ auth }) => {
    if (!auth) return handleDropdownError('Please connect your account first');
    try {
      const { records, truncated } = await biginRecords.listAll({
        connection: getBiginConnection(auth),
        module: 'Products',
        fields: 'Product_Name,Owner,Product_Code,Product_Category,Unit_Price,Description,Tag,Product_Active',
      });
      if (records.length === 0) {
        return handleDropdownError('No products found. Please add products first.');
      }
      return {
        disabled: false,
        options: records.map((a) => ({ label: str(a['Product_Name']) || str(a['id']), value: JSON.stringify(a) })),
        placeholder: truncated ? BIGIN_TRUNCATED_MULTI_PLACEHOLDER : undefined,
      };
    } catch (error) {
      return handleDropdownFailure({ things: 'products', error });
    }
  },
});

export const tagsDropdown = ({
  module,
  description = 'Only tags that already exist in Bigin are listed',
}: {
  module: string;
  description?: string;
}) =>
  Property.MultiSelectDropdown({
    auth: biginAuth,
    displayName: 'Tags',
    description,
    required: false,
    refreshers: ['auth'],
    defaultValue: [],
    options: async ({ auth }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      try {
        const { accessToken, apiDomain } = getBiginConnection(auth);
        const resp = await biginApiService.fetchTags(accessToken, apiDomain, module);
        const tags = toObjects(isObject(resp) ? resp['tags'] : undefined);
        if (tags.length === 0) {
          return handleDropdownError('No tags found. Please add tags first.');
        }
        return {
          disabled: false,
          options: tags.map((a) => ({ label: str(a['name']), value: str(a['name']) })),
        };
      } catch (error) {
        return handleDropdownFailure({ things: 'tags', error });
      }
    },
  });

export const SubPipelineorStageDropdown = <R extends boolean>({
  displayName,
  description,
  fieldLabel,
  required,
}: {
  displayName: string;
  description: string;
  fieldLabel: string;
  required: R;
}) =>
  Property.Dropdown({
    auth: biginAuth,
    displayName,
    description,
    required,
    refreshers: ['auth', 'pipeline'],
    options: async ({ auth, pipeline }) => {
      if (!auth) return handleDropdownError('Please connect your account first');
      if (!pipeline) return handleDropdownError('Please select a pipeline first');
      try {
        const { accessToken, apiDomain } = getBiginConnection(auth);
        const response = await biginApiService.fetchLayouts(accessToken, apiDomain, 'Pipelines');
        const layouts = toObjects(isObject(response) ? response['layouts'] : undefined);
        const pipelineId = parseJsonObject(pipeline)['id'];
        const layout = layouts.find((l) => l['id'] === pipelineId);
        if (!layout) return handleDropdownError('Pipeline not found');
        const field = findPipelineField({
          layout,
          apiName: fieldLabel === 'Stage' ? 'Stage' : 'Sub_Pipeline',
          label: fieldLabel,
        });
        const values = toObjects(field?.['pick_list_values']);
        return {
          disabled: false,
          options: values.map((pl) => ({ label: str(pl['display_value']), value: str(pl['actual_value']) })),
        };
      } catch (error) {
        return handleDropdownFailure({ things: `${fieldLabel} values`, error });
      }
    },
  });

export const biginAiProps = {
  module: (description: string) =>
    Property.StaticDropdown({
      displayName: 'Module',
      description,
      required: true,
      options: { options: BIGIN_RECORD_MODULES },
    }),
  id: <R extends boolean>({ displayName, description, required }: { displayName: string; description: string; required: R }) =>
    Property.ShortText({ displayName, description, required }),
  text: <R extends boolean>({ displayName, description, required }: { displayName: string; description: string; required: R }) =>
    Property.ShortText({ displayName, description, required }),
  longText: <R extends boolean>({ displayName, description, required }: { displayName: string; description: string; required: R }) =>
    Property.LongText({ displayName, description, required }),
  ownerId: () =>
    Property.ShortText({
      displayName: 'Owner ID',
      description: 'Bigin user id to own the record. Resolve it with List Users (Agent).',
      required: false,
    }),
  tags: () =>
    Property.Array({
      displayName: 'Tags',
      description: 'Tag names to add. On update, existing tags are kept.',
      required: false,
    }),
  relatedModule: () =>
    Property.StaticDropdown({
      displayName: 'Related Module',
      description: 'Module of the record this activity is linked to. Set together with Related Record ID.',
      required: false,
      options: {
        options: [
          { label: 'Contacts', value: 'Contacts' },
          { label: 'Companies (Accounts)', value: 'Accounts' },
          { label: 'Pipelines (Deals)', value: 'Pipelines' },
        ],
      },
    }),
  relatedId: () =>
    Property.ShortText({
      displayName: 'Related Record ID',
      description: 'Id of the Contact, Company or Pipeline record this activity is linked to.',
      required: false,
    }),
  additionalFields: () =>
    Property.Json({
      displayName: 'Additional Fields',
      description: 'Extra Bigin fields as a JSON object of field API names to values (e.g. custom fields). Merged last, so these override the fields above.',
      required: false,
    }),
};

function relatedRecordSource(type: unknown) {
  switch (type) {
    case 'Contacts':
      return { module: 'Contacts', fields: 'First_Name,Last_Name', toLabel: contactLabel };
    case 'Pipelines':
      return { module: 'Pipelines', fields: 'Deal_Name', toLabel: (record: Record<string, unknown>) => str(record['Deal_Name']) };
    case 'Companies':
      return { module: 'Accounts', fields: 'Account_Name', toLabel: (record: Record<string, unknown>) => str(record['Account_Name']) };
    default:
      return undefined;
  }
}

type BiginAuthValue = { access_token: string; data: Record<string, unknown> };
