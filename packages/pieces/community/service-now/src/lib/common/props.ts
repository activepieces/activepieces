import { HttpError } from '@activepieces/pieces-common';
import { Property, DynamicPropsValue, PieceAuth, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { z } from 'zod';
import { ServiceNowClient } from './client';
import { CatalogItem } from './types';

export const servicenowAuth = PieceAuth.CustomAuth({
  required: true,
  description:
    '1. Open your ServiceNow instance and copy the address up to `.service-now.com`, such as `https://dev12345.service-now.com`.\n2. Use a ServiceNow user that signs in with a username and password, not single sign-on (SSO).\n3. Give that user access to the tables you need, for example the `itil` role for incidents.',
  props: {
    instanceUrl: Property.ShortText({
      displayName: 'Instance URL',
      description: 'Stop after the domain, without the page path.',
      placeholder: 'https://dev12345.service-now.com',
      required: true,
    }),
    username: Property.ShortText({
      displayName: 'Username',
      description: 'The user name, not the email address.',
      required: true,
    }),
    password: PieceAuth.SecretText({
      displayName: 'Password',
      description: 'The password this user signs in with.',
      required: true,
    }),
  },
});

export const tableDropdown = createTableDropdown({ required: true });

export const optionalTableDropdown = createTableDropdown({ required: false });

export const recordDropdown = Property.Dropdown({
  auth: servicenowAuth,
  displayName: 'Record',
  description: 'The 50 latest records. Not listed? Enter its Sys ID below.',
  required: false,
  refreshers: ['table'],
  options: async ({ auth, table }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect ServiceNow first.',
        options: [],
      };
    }
    if (typeof table !== 'string' || !table) {
      return {
        disabled: true,
        placeholder: 'Pick a table first.',
        options: [],
      };
    }

    try {
      const client = createServiceNowClient(auth);

      const records = await client.getRecordsForDropdown(table);
      return {
        disabled: false,
        placeholder: records.length === 0 ? 'No records found.' : undefined,
        options: records,
      };
    } catch (error) {
      return {
        disabled: true,
        placeholder: loadFailureText(error),
        options: [],
      };
    }
  },
});

export const catalogItemDropdown = Property.Dropdown({
  auth: servicenowAuth,
  displayName: 'Catalog Item',
  description: 'The first 100 items. Not listed? Enter its Sys ID below.',
  required: false,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        placeholder: 'Connect ServiceNow first.',
        options: [],
      };
    }

    try {
      const client = createServiceNowClient(auth);

      const items = await client.listCatalogItems({ limit: 100 });
      return {
        disabled: false,
        placeholder: items.length === 0 ? 'No catalog items found.' : undefined,
        options: items.map((item) => ({
          label: catalogItemLabel(item),
          value: item.sys_id,
        })),
      };
    } catch (error) {
      return {
        disabled: true,
        placeholder: loadFailureText(error),
        options: [],
      };
    }
  },
});

export const recordSysIdProp = Property.ShortText({
  displayName: 'Record Sys ID',
  description: 'Used only when no record is picked above.',
  placeholder: '9d385017c611228701d22104cc95c371',
  required: false,
});

export const catalogItemSysIdProp = Property.ShortText({
  displayName: 'Catalog Item Sys ID',
  description: 'Used only when no item is picked above.',
  placeholder: '9d385017c611228701d22104cc95c371',
  required: false,
});

export const displayValueProp = Property.StaticDropdown({
  displayName: 'Return Display Values',
  description: 'Display values are readable names, actual values are codes and IDs.',
  required: false,
  defaultValue: 'false',
  options: {
    disabled: false,
    options: [
      { label: 'Actual values', value: 'false' },
      { label: 'Display values', value: 'true' },
      { label: 'Both', value: 'all' },
    ],
  },
});

export const fieldsToReturnProp = Property.Array({
  displayName: 'Fields to Return',
  description: 'Column names such as number or state. Empty returns all.',
  required: false,
});

export const excludeReferenceLinksProp = Property.Checkbox({
  displayName: 'Exclude Reference Links',
  description: 'Leaves out the API link that comes with each linked record.',
  required: false,
  defaultValue: false,
  advanced: true,
});

export const queryNoDomainProp = Property.Checkbox({
  displayName: 'Include All Domains',
  description: 'Needs the admin or query_no_domain_table_api role.',
  required: false,
  defaultValue: false,
  advanced: true,
});

export const uiViewProp = Property.StaticDropdown({
  displayName: 'UI View',
  description: "Returns this view's fields. Fields to Return wins if both are set.",
  required: false,
  advanced: true,
  options: {
    disabled: false,
    options: [
      { label: 'Desktop', value: 'desktop' },
      { label: 'Mobile', value: 'mobile' },
      { label: 'Both', value: 'both' },
    ],
  },
});

export const inputDisplayValueProp = Property.Checkbox({
  displayName: 'Use Display Values for Input',
  description: "Lets you write names, such as a user's name, instead of Sys IDs.",
  required: false,
  defaultValue: false,
  advanced: true,
});

export const ENCODED_QUERY_COPY = {
  description: 'In ServiceNow, right-click a list filter and choose Copy query.',
  placeholder: 'active=true^priority=1',
};

export function createServiceNowClient(auth: AppConnectionValueForAuthProperty<typeof servicenowAuth>): ServiceNowClient {
  return new ServiceNowClient({
    instanceUrl: auth.props.instanceUrl,
    auth: {
      type: 'basic',
      username: auth.props.username,
      password: auth.props.password,
    },
  });
}

export function resolveSysId({
  selected,
  manual,
  label = 'record',
}: {
  selected: string | undefined;
  manual: string | undefined;
  label?: string;
}): string {
  const value = selected || manual;
  if (!value) {
    throw new Error(
      `Either ${label} selection or manual sys_id must be provided`
    );
  }
  return value;
}

function createTableDropdown<R extends boolean>({ required }: { required: R }) {
  return Property.Dropdown({
    auth: servicenowAuth,
    displayName: 'Table',
    description: 'Common tables come first. Not listed? Use ƒ and type its name.',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect ServiceNow first.',
          options: [],
        };
      }

      try {
        const client = createServiceNowClient(auth);

        const tables = await client.getTables();
        return {
          disabled: false,
          options: tables,
        };
      } catch (error) {
        return {
          disabled: true,
          placeholder: loadFailureText(error),
          options: [],
        };
      }
    },
  });
}

function loadFailureText(error: unknown): string {
  if (!(error instanceof HttpError)) {
    return 'No answer from ServiceNow. Check the instance URL.';
  }
  const { status, body } = error.response;
  if (status === 401) {
    return 'Sign-in failed. Check connection.';
  }
  if (status === 403) {
    return 'This user has no access to this list.';
  }
  if (status >= 500) {
    return `ServiceNow error ${status}. Try again later.`;
  }
  const parsed = ErrorBodySchema.safeParse(body);
  return parsed.success ? `ServiceNow: ${parsed.data.error.message}` : `ServiceNow error ${status}.`;
}

const ErrorBodySchema = z.object({ error: z.object({ message: z.string().min(1) }) });

function catalogItemLabel(item: CatalogItem): string {
  if (!item.name) {
    return item.sys_id;
  }
  return item.short_description
    ? `${item.name} – ${item.short_description}`
    : item.name;
}