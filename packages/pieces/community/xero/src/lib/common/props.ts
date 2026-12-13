import { OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpError,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';

export function buildTenantOptions({
  connections,
}: {
  connections: XeroTenantConnection[] | null | undefined;
}) {
  const tenants = Array.isArray(connections)
    ? connections.filter((connection) => typeof connection?.tenantId === 'string' && connection.tenantId.length > 0)
    : [];
  if (tenants.length === 0) {
    return {
      disabled: true,
      options: [],
      placeholder: 'No Xero organisations are connected. Reconnect and pick at least one.',
    };
  }
  const organisationsFirst = [
    ...tenants.filter((tenant) => tenant.tenantType === 'ORGANISATION'),
    ...tenants.filter((tenant) => tenant.tenantType !== 'ORGANISATION'),
  ];
  return {
    disabled: false,
    options: organisationsFirst.map((tenant) => ({
      label: tenantLabel({ tenant }),
      value: tenant.tenantId,
    })),
  };
}

export const props = {
  tenant_id: Property.Dropdown({
    auth: xeroAuth,
    displayName: 'Organisation',
    description: 'The Xero organisation this step works in.',
    refreshers: [],
    required: true,
    options: async ({ auth }) => {
      if (!auth)
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your Xero account first.',
        };

      try {
        const result = await httpClient.sendRequest<XeroTenantConnection[]>({
          method: HttpMethod.GET,
          url: 'https://api.xero.com/connections',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: auth.access_token,
          },
        });
        return buildTenantOptions({ connections: result.body });
      } catch (error) {
        if (error instanceof HttpError) {
          return {
            disabled: true,
            options: [],
            placeholder: `Could not load Xero organisations (HTTP ${error.response.status}). Reconnect Xero and try again.`,
          };
        }
        throw error;
      }
    },
  }),
  invoice_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Invoice',
      description: 'Pick an invoice or bill, or search by number.',
      required,
      refreshers: ['tenant_id'],
      refreshOnSearch: true,
      options: async ({ auth, propsValue, tenant_id }, { searchValue }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: `https://api.xero.com/api.xro/2.0/Invoices?summaryOnly=true&page=1${searchParam({ searchValue })}`,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const invoices: any[] = result.body?.Invoices ?? [];
          const options = invoices.slice(0, 100).map((inv) => {
            const labelParts = [inv.InvoiceNumber || inv.InvoiceID];
            if (inv.Contact?.Name) labelParts.push(inv.Contact.Name);
            if (inv.Status) labelParts.push(inv.Status);
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: inv.InvoiceID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load invoices',
        };
      },
    }),
  payable_invoice_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Invoice to Pay',
      description: 'Authorised invoices and bills.',
      required,
      refreshers: ['tenant_id'],
      refreshOnSearch: true,
      options: async ({ auth, propsValue, tenant_id }, { searchValue }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const url =
          `https://api.xero.com/api.xro/2.0/Invoices?summaryOnly=true&page=1&Statuses=AUTHORISED${searchParam({ searchValue })}`;

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const invoices: any[] = result.body?.Invoices ?? [];
          const options = invoices.slice(0, 100).map((inv) => {
            const labelParts = [
              inv.Type,
              inv.InvoiceNumber || inv.InvoiceID,
              inv.Contact?.Name,
              inv.AmountDue ? `Due ${inv.AmountDue}` : undefined,
            ];
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: inv.InvoiceID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load invoices',
        };
      },
    }),
  sales_invoice_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Sales Invoice',
      description: 'Only submitted, authorised or paid invoices can be emailed.',
      required,
      refreshers: ['tenant_id'],
      refreshOnSearch: true,
      options: async ({ auth, propsValue, tenant_id }, { searchValue }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const url =
          `https://api.xero.com/api.xro/2.0/Invoices?summaryOnly=true&page=1&Statuses=SUBMITTED,AUTHORISED,PAID&where=Type%3d%3d%22ACCREC%22${searchParam({ searchValue })}`;

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const invoices: any[] = result.body?.Invoices ?? [];
          const options = invoices.slice(0, 100).map((inv) => {
            const labelParts = [inv.InvoiceNumber || inv.InvoiceID];
            if (inv.Contact?.Name) labelParts.push(inv.Contact.Name);
            if (inv.Status) labelParts.push(inv.Status);
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: inv.InvoiceID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load sales invoices',
        };
      },
    }),
  editable_sales_invoice_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Sales Invoice',
      description: 'Draft or submitted invoices; authorised ones too when allowed above.',
      required,
      refreshers: ['tenant_id', 'allow_authorised'],
      refreshOnSearch: true,
      options: async ({ auth, propsValue, tenant_id, allow_authorised }, { searchValue }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const allowAuthorised = Boolean(
          typeof allow_authorised !== 'undefined'
            ? allow_authorised
            : (propsValue as Record<string, unknown>)?.['allow_authorised']
        );
        const statuses = allowAuthorised
          ? 'DRAFT,SUBMITTED,AUTHORISED'
          : 'DRAFT,SUBMITTED';
        const url =
          `https://api.xero.com/api.xro/2.0/Invoices?summaryOnly=true&page=1&Statuses=${encodeURIComponent(statuses)}&where=Type%3d%3d%22ACCREC%22${searchParam({ searchValue })}`;

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const invoices: any[] = result.body?.Invoices ?? [];
          const options = invoices.slice(0, 100).map((inv) => {
            const labelParts = [inv.InvoiceNumber || inv.InvoiceID];
            if (inv.Contact?.Name) labelParts.push(inv.Contact.Name);
            if (inv.Status) labelParts.push(inv.Status);
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: inv.InvoiceID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load sales invoices',
        };
      },
    }),
  credit_note_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Credit Note',
      description: 'Pick a credit note.',
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/api.xro/2.0/CreditNotes',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const creditNotes: any[] = result.body?.CreditNotes ?? [];
          const options = creditNotes.slice(0, 50).map((cn) => {
            const labelParts = [cn.CreditNoteNumber || cn.CreditNoteID];
            if (cn.Contact?.Name) labelParts.push(cn.Contact.Name);
            if (cn.Type) labelParts.push(cn.Type);
            if (cn.Status) labelParts.push(cn.Status);
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: cn.CreditNoteID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load credit notes',
        };
      },
  }),
  contact_id: (required = false) =>
    Property.ShortText({
      displayName: 'Contact ID',
      description: 'Leave empty to create a contact; fill in to update that contact.',
      required: required,
    }),
  contact_dropdown: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Contact',
      description: 'Pick a contact, or search by name.',
      required,
      refreshers: ['tenant_id'],
      refreshOnSearch: true,
      options: async ({ auth, propsValue, tenant_id }, { searchValue }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: `https://api.xero.com/api.xro/2.0/Contacts?summaryOnly=true&page=1${searchParam({ searchValue })}`,
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const contacts: any[] = result.body?.Contacts ?? [];
          const options = contacts.slice(0, 100).map((c) => {
            const labelParts = [c.Name];
            if (c.EmailAddress) labelParts.push(c.EmailAddress);
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: c.ContactID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load contacts',
        };
      },
    }),
  contact_name: (required = false) =>
    Property.ShortText({
      displayName: 'Contact Name',
      description: "The contact's full name.",
      required: required,
    }),
  contact_email: (required = false) =>
    Property.ShortText({
      displayName: 'Contact Email',
      description: "The contact's email address.",
      placeholder: 'name@example.com',
      required: required,
    }),
  bank_account_id: (required = false, labels: { displayName: string; description: string } = { displayName: 'Bank Account', description: 'Pick a bank account.' }) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: labels.displayName,
      description: labels.description,
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/api.xro/2.0/Accounts',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const accounts: any[] = result.body?.Accounts ?? [];
          const options = accounts
            .filter(
              (acc) => acc?.Type === 'BANK' || acc?.EnablePaymentsToAccount === true
            )
            .slice(0, 100)
            .map((acc) => {
              const labelParts = [acc.Name || acc.Code || acc.AccountID];
              if (acc.Code) labelParts.push(acc.Code);
              return {
                label: labelParts.filter(Boolean).join(' • '),
                value: acc.AccountID,
              };
            });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load bank accounts',
        };
      },
    }),
  branding_theme_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Branding Theme',
      description: 'Controls the layout and logo of the document.',
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/api.xro/2.0/BrandingThemes',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const themes: any[] = result.body?.BrandingThemes ?? [];
          const options = themes.slice(0, 50).map((t) => ({
            label: t.Name || t.BrandingThemeID,
            value: t.BrandingThemeID,
          }));
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load branding themes',
        };
      },
    }),
  purchase_order_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Purchase Order',
      description: 'Pick a purchase order.',
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/api.xro/2.0/PurchaseOrders?page=1',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const pos: any[] = result.body?.PurchaseOrders ?? [];
          const options = pos.slice(0, 100).map((po) => {
            const labelParts = [
              po.PurchaseOrderNumber || po.PurchaseOrderID,
              po.Contact?.Name,
              po.Status,
            ];
            return {
              label: labelParts.filter(Boolean).join(' • '),
              value: po.PurchaseOrderID,
            };
          });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load purchase orders',
        };
      },
    }),
  account_code: (allowedTypes: string[], required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Account',
      description: 'Pick an account.',
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/api.xro/2.0/Accounts',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const accounts: any[] = result.body?.Accounts ?? [];
          const options = accounts
            .filter((acc) =>
              Array.isArray(allowedTypes)
                ? allowedTypes.includes(acc?.Type)
                : true
            )
            .slice(0, 200)
            .map((acc) => {
              const labelParts = [acc.Name || acc.Code || acc.AccountID];
              if (acc.Code) labelParts.push(acc.Code);
              if (acc.Type) labelParts.push(acc.Type);
              return {
                label: labelParts.filter(Boolean).join(' • '),
                value: acc.AccountID,
              };
            });
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load accounts',
        };
      },
    }),
  project_id: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Project',
      description: 'Pick a project.',
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/projects.xro/2.0/Projects?page=1',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const projects: any[] = result.body?.items ?? result.body?.Projects ?? [];
          const options = projects.slice(0, 200).map((p) => ({
            label: p.name || p.projectId,
            value: p.projectId,
          }));
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load projects',
        };
      },
    }),
  currency_code: (required = false) =>
      Property.Dropdown({
        auth: xeroAuth,

      displayName: 'Currency',
      description: 'Pick a currency.',
      required,
      refreshers: ['tenant_id'],
      options: async ({ auth, propsValue, tenant_id }) => {
        if (!auth)
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Xero account first.',
          };

        const rawTenant = tenant_id ?? (propsValue as Record<string, any>)?.['tenant_id'];
        const tenantId: string | undefined =
          typeof rawTenant === 'string'
            ? rawTenant
            : rawTenant?.value || rawTenant?.tenantId || rawTenant?.id;
        if (!tenantId)
          return {
            disabled: true,
            options: [],
            placeholder: 'Select an organisation first.',
          };

        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.xero.com/api.xro/2.0/Currencies',
          authentication: {
            type: AuthenticationType.BEARER_TOKEN,
            token: (auth as OAuth2PropertyValue).access_token,
          },
          headers: {
            'Xero-Tenant-Id': tenantId,
          },
        };

        const result = await httpClient.sendRequest<Record<string, any>>(request);
        if (result.status === 200) {
          const currencies: any[] = result.body?.Currencies ?? [];
          const options = currencies.slice(0, 300).map((c) => ({
            label: `${c.Code} • ${c.Description ?? ''}`.trim(),
            value: c.Code,
          }));
          return { disabled: false, options };
        }

        return {
          disabled: true,
          options: [],
          placeholder: 'Unable to load currencies',
        };
      },
    }),
};

function searchParam({ searchValue }: { searchValue?: string }): string {
  const term = typeof searchValue === 'string' ? searchValue.trim() : '';
  return term.length > 0 ? `&searchTerm=${encodeURIComponent(term)}` : '';
}

function tenantLabel({ tenant }: { tenant: XeroTenantConnection }) {
  const name = tenant.tenantName && tenant.tenantName.trim().length > 0 ? tenant.tenantName : tenant.tenantId;
  return tenant.tenantType === 'ORGANISATION' ? name : `${name} (${tenant.tenantType})`;
}

export type XeroTenantConnection = {
  id: string;
  tenantId: string;
  tenantType: string;
  tenantName: string | null;
};
