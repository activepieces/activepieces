import { DropdownOption, DropdownState, DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventClient } from './client';
import { TarventCredentials, tarventTransport } from './transport';

export const tarventCommon = {
  customEventId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Custom Event',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const result = await tarventClient.listAll<{ key: string; name: string }>({
              auth: credentials,
              operation: 'GetCustomEvents',
              field: 'customApiEvents',
              selection: 'id key name',
            });
            return { ...result, options: result.items.map((e) => ({ label: e.name, value: e.key })) };
          },
        }),
    }),
  campaignId: (required = false, description = '', ignoreStatus = false, isEvent = false) =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Campaign',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const result = await tarventClient.listAll<{ id: string; name: string }>({
              auth: credentials,
              operation: 'GetCampaigns',
              field: 'campaigns',
              selection: 'id name',
              argDefs: ', $where: CampaignInfoFilterInput, $order: [CampaignInfoSortInput!]',
              args: ', where: $where, order: $order',
              variables: { where: tarventClient.dropdownCampaignWhere({ ignoreStatus, isEvent }), order: [{ modifiedUtc: 'DESC' }] },
            });
            return { ...result, options: result.items.map((c) => ({ label: c.name, value: c.id })) };
          },
        }),
    }),
  campaignLinkId: (required = false) =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Campaign Link',
      description: 'Used only with a specific campaign. Fires for clicks on this link.',
      required,
      refreshers: ['campaignId'],
      options: async ({ auth, campaignId }) => {
        if (!campaignId) {
          return { disabled: true, placeholder: 'Select a campaign first', options: [] };
        }
        return loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const links = await tarventTransport.field<{ id: string; url: string }[]>({
              auth: credentials,
              query: 'query GetCampaignLinks($id: String!) { campaignLinks(id: $id) { id url } }',
              variables: { id: campaignId },
              name: 'campaignLinks',
            });
            return { truncated: false, options: links.map((l) => ({ label: l.url, value: l.id })) };
          },
        });
      },
    }),
  journeyId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Journey',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const result = await tarventClient.listAll<{ id: string; name: string }>({
              auth: credentials,
              operation: 'GetJourneys',
              field: 'journeys',
              selection: 'id name',
            });
            return { ...result, options: result.items.map((j) => ({ label: j.name, value: j.id })) };
          },
        }),
    }),
  campaignScope: Property.DynamicProperties({
    auth: tarventAuth,
    displayName: 'Time Window',
    refreshers: ['campaignType'],
    required: false,
    props: async ({ campaignType }) => {
      if (String(campaignType) !== 'AnyX') {
        return {};
      }
      const prop: DynamicPropsValue = {
        campaignRange: Property.Number({ displayName: 'Within Last', description: 'How many periods back to look.', required: true }),
        campaignPeriod: Property.StaticDropdown({
          displayName: 'Period',
          required: true,
          options: {
            options: [
              { label: 'Hours', value: 'h' },
              { label: 'Days', value: 'd' },
              { label: 'Weeks', value: 'w' },
              { label: 'Months', value: 'm' },
            ],
          },
          defaultValue: 'd',
        }),
      };
      return prop;
    },
  }),
  audienceId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Audience',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const result = await tarventClient.listAll<{ id: string; name: string }>({
              auth: credentials,
              operation: 'GetAudiences',
              field: 'audiences',
              selection: 'id name',
            });
            return { ...result, options: result.items.map((a) => ({ label: a.name, value: a.id })) };
          },
        }),
    }),
  audienceGroupId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Audience Group',
      description,
      required,
      refreshers: ['audienceId'],
      options: async ({ auth, audienceId }) => groupOptions({ auth: auth?.props, audienceId }),
    }),
  audienceGroupIds: (required = false, description = '') =>
    Property.MultiSelectDropdown({
      auth: tarventAuth,
      displayName: 'Audience Groups',
      description,
      required,
      refreshers: ['audienceId'],
      options: async ({ auth, audienceId }) => groupOptions({ auth: auth?.props, audienceId }),
    }),
  audienceFormId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Audience Form',
      description,
      required,
      refreshers: ['audienceId'],
      options: async ({ auth, audienceId }) => {
        if (!audienceId) {
          return { disabled: true, placeholder: 'Please select an audience first', options: [] };
        }
        return loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const result = await tarventClient.listAll<{ id: string; name: string }>({
              auth: credentials,
              operation: 'GetForms',
              field: 'forms',
              selection: 'id name',
              argDefs: ', $audienceId: String, $order: [FormInfoSortInput!]',
              args: ', audienceId: $audienceId, order: $order',
              variables: { audienceId, order: [{ name: 'ASC' }] },
            });
            return { ...result, options: result.items.map((f) => ({ label: f.name, value: f.id })) };
          },
        });
      },
    }),
  audienceDataFields: Property.DynamicProperties({
    displayName: 'Data Fields',
    auth: tarventAuth,
    refreshers: ['audienceId'],
    required: false,
    props: async ({ auth, audienceId }) => {
      if (!auth || !audienceId) {
        return {};
      }
      const { items } = await tarventClient.listAll<TarventDataField>({
        auth: auth.props,
        operation: 'GetDataFields',
        field: 'audienceDataFields',
        selection: 'id dataType labelText required isSystem defaultValue isGdprField',
        argDefs: ', $audienceId: String!',
        args: ', audienceId: $audienceId',
        variables: { audienceId },
      });
      return Object.fromEntries(
        items.filter((f) => !f.isSystem || f.isGdprField).map((f) => [f.id, dataFieldProperty({ field: f })]),
      );
    },
  }),
  contactId: Property.ShortText({
    displayName: 'Contact ID',
    description: "Find it on the contact's details page in Tarvent, or use Find Contact.",
    required: true,
  }),
  name: (displayName: string, required: boolean, description = '') =>
    Property.ShortText({ displayName, description, required }),
  include: Property.StaticDropdown({
    displayName: 'Contact Data',
    description: 'How much of the contact each event carries.',
    required: true,
    defaultValue: 'BASIC',
    display: 'cards',
    options: {
      options: [
        { label: 'All Fields', value: 'EXTENDED', description: 'Full profile', icon: 'users' },
        { label: 'Basic', value: 'BASIC', description: 'ID and email', icon: 'user' },
      ],
    },
  }),
  entity: Property.StaticDropdown({
    displayName: 'Email Type',
    description: 'Which emails fire the trigger.',
    required: true,
    defaultValue: 'BOTH',
    display: 'cards',
    options: {
      options: [
        { label: 'Both', value: 'BOTH', description: 'Any email', icon: 'inbox' },
        { label: 'Campaign', value: 'CAMPAIGN', description: 'Marketing', icon: 'send' },
        { label: 'Transactional', value: 'TRANSACTION', description: 'One-to-one', icon: 'user' },
      ],
    },
  }),
  tagId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Tag',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) => tagOptions({ auth: auth?.props }),
    }),
  tagIds: (required = false, description = '') =>
    Property.MultiSelectDropdown({
      auth: tarventAuth,
      displayName: 'Tags',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) => tagOptions({ auth: auth?.props }),
    }),
  txGroupName: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Transaction Group',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const data = await tarventTransport.graphql<{ transactionGroupNames?: string[] | null }>({
              auth: credentials,
              query: 'query GetTxGroupNames { transactionGroupNames }',
            });
            return { truncated: false, options: (data.transactionGroupNames ?? []).map((n) => ({ label: n, value: n })) };
          },
        }),
    }),
  templateId: (required = false, description = '') =>
    Property.Dropdown({
      auth: tarventAuth,
      displayName: 'Template',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          auth: auth?.props,
          load: async (credentials) => {
            const result = await tarventClient.listAll<{ id: string; name: string }>({
              auth: credentials,
              operation: 'GetTemplates',
              field: 'templates',
              selection: 'id name',
            });
            return { ...result, options: result.items.map((t) => ({ label: t.name, value: t.id })) };
          },
        }),
    }),
  landingPageId: Property.Dropdown({
    auth: tarventAuth,
    displayName: 'Landing Page',
    description: 'Only fire for calls to action on this page.',
    required: false,
    refreshers: [],
    options: async ({ auth }) =>
      loadOptions({
        auth: auth?.props,
        load: async (credentials) => {
          const result = await tarventClient.listAll<{ id: string; name: string }>({
            auth: credentials,
            operation: 'GetLandingPages',
            field: 'landingPages',
            selection: 'id name',
          });
          return { ...result, options: result.items.map((p) => ({ label: p.name, value: p.id })) };
        },
      }),
  }),
  surveyId: Property.Dropdown({
    auth: tarventAuth,
    displayName: 'Survey',
    description: 'Only fire when this survey is submitted.',
    required: false,
    refreshers: [],
    options: async ({ auth }) =>
      loadOptions({
        auth: auth?.props,
        load: async (credentials) => {
          const result = await tarventClient.listAll<{ id: string; name: string }>({
            auth: credentials,
            operation: 'GetSurveys',
            field: 'surveys',
            selection: 'id name',
          });
          return { ...result, options: result.items.map((s) => ({ label: s.name, value: s.id })) };
        },
      }),
  }),
  limit: Property.Number({
    displayName: 'Limit',
    description: 'Results per run, 1 to 50. Use Next Cursor to get more.',
    required: false,
    defaultValue: 50,
    display: 'stepper',
    min: 1,
    max: 50,
    step: 1,
  }),
  cursor: Property.ShortText({
    displayName: 'Cursor',
    description: 'Next Cursor from a previous run, to get the next page.',
    required: false,
    advanced: true,
  }),
  pageLimit,
  trimmed,
  requireText,
  checkLength,
  splitEmail,
  profileFromDataFields,
  isChoice,
};

function isChoice({ value, yes, no }: { value: unknown; yes: string; no: string }): boolean {
  const text = String(value).trim().toLowerCase();
  if (text === yes.toLowerCase()) {
    return true;
  }
  if (text === no.toLowerCase()) {
    return false;
  }
  throw new Error(`Choose ${yes} or ${no}.`);
}

function splitEmail(email: string): { localPart: string; domain: string } {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) {
    throw new Error('Email address must look like name@example.com.');
  }
  return { localPart: email.slice(0, at), domain: email.slice(at + 1) };
}

function checkLength({ value, label, max }: { value: string | undefined; label: string; max: number }): void {
  if (value !== undefined && value.length > max) {
    throw new Error(`${label} must be ${max} characters or fewer.`);
  }
}

function pageLimit(value: unknown): number {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (parsed === undefined || parsed === null || parsed === '') {
    return 50;
  }
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
    throw new Error('Limit must be a whole number between 1 and 50.');
  }
  return parsed;
}

function trimmed(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

function requireText({ value, label }: { value: unknown; label: string }): string {
  const text = trimmed(value);
  if (!text) {
    throw new Error(`${label} is required.`);
  }
  return text;
}

function profileFromDataFields(fields: Record<string, unknown> | undefined): { dataFieldId: string; value: string }[] {
  return Object.entries(fields ?? {}).flatMap(([dataFieldId, raw]) => {
    if (raw === undefined || raw === null || raw === '') {
      return [];
    }
    const text = typeof raw === 'string' ? raw : typeof raw === 'number' || typeof raw === 'boolean' ? String(raw) : JSON.stringify(raw);
    return [{ dataFieldId, value: isIsoDateTime(text) ? formatYmd(text) : text }];
  });
}

function isIsoDateTime(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/.test(text) && !Number.isNaN(Date.parse(text));
}

function formatYmd(text: string): string {
  const date = new Date(text);
  return `${date.getUTCFullYear()}/${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
}

function dataFieldProperty({ field }: { field: TarventDataField }) {
  if (field.isGdprField) {
    const label = field.labelText.replace('GDPR_', '');
    return Property.StaticDropdown({
      displayName: `${label} (GDPR Permission)`,
      description: `Sets the ${label} GDPR permission. Leave empty to keep the current value.`,
      required: field.required,
      options: {
        options: [
          { label: 'Allow', value: '1' },
          { label: 'Do not allow', value: '0' },
        ],
      },
    });
  }
  const description = helpText({ field });
  if (field.dataType === 'NUMBER') {
    return Property.Number({ displayName: field.labelText, required: field.required, description });
  }
  if (field.dataType === 'DATE' || field.dataType === 'DATE_TIME') {
    return Property.DateTime({ displayName: field.labelText, required: field.required, description });
  }
  return Property.ShortText({ displayName: field.labelText, required: field.required, description });
}

function helpText({ field }: { field: TarventDataField }): string {
  switch (field.dataType) {
    case 'NUMBER':
      return 'Must contain only numbers. Up to 255 characters.';
    case 'ZIP_CODE':
      return 'US only. Format: ##### or #####-####. Up to 10 characters.';
    case 'BIRTHDAY':
    case 'DATE':
    case 'DATE_TIME':
    case 'PHONE':
      return '';
    default:
      return `${field.defaultValue ? `Default value: ${field.defaultValue}. ` : ''}Up to 255 characters.`;
  }
}

async function loadOptions({
  auth,
  load,
}: {
  auth: TarventCredentials | undefined;
  load: (auth: TarventCredentials) => Promise<{ options: DropdownOption<string>[]; truncated: boolean }>;
}): Promise<DropdownState<string>> {
  if (!auth) {
    return { disabled: true, placeholder: 'Please connect your account first', options: [] };
  }
  try {
    const { options, truncated } = await load(auth);
    return {
      disabled: false,
      options,
      placeholder: truncated ? 'Showing the first results only. Use a custom value for others.' : undefined,
    };
  } catch (error) {
    return {
      disabled: true,
      placeholder: `Could not load options: ${error instanceof Error ? error.message : 'unknown error'}`,
      options: [],
    };
  }
}

async function groupOptions({ auth, audienceId }: { auth: TarventCredentials | undefined; audienceId: unknown }): Promise<DropdownState<string>> {
  if (!audienceId) {
    return { disabled: true, placeholder: 'Please select an audience first', options: [] };
  }
  return loadOptions({
    auth,
    load: async (credentials) => {
      const result = await tarventClient.listAll<{ id: string; name: string }>({
        auth: credentials,
        operation: 'GetAudienceGroups',
        field: 'audienceGroups',
        selection: 'id name',
        argDefs: ', $audienceId: String!, $order: [AudienceGroupInfoSortInput!], $where: AudienceGroupInfoFilterInput',
        args: ', audienceId: $audienceId, order: $order, where: $where',
        variables: { audienceId, order: [{ name: 'ASC' }], where: { isDynamic: { eq: false } } },
      });
      return { ...result, options: result.items.map((g) => ({ label: g.name, value: g.id })) };
    },
  });
}

async function tagOptions({ auth }: { auth: TarventCredentials | undefined }): Promise<DropdownState<string>> {
  return loadOptions({
    auth,
    load: async (credentials) => {
      const result = await tarventClient.listAll<{ name: string }>({
        auth: credentials,
        operation: 'GetTags',
        field: 'tags',
        selection: 'name',
      });
      return { ...result, options: result.items.map((t) => ({ label: t.name, value: t.name })) };
    },
  });
}

type TarventDataField = {
  id: string;
  dataType: string;
  labelText: string;
  required: boolean;
  isSystem: boolean;
  defaultValue: string;
  isGdprField: boolean;
};
