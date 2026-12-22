import { createAction, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioOutputSchemas } from '../common/output-schemas';

export const createSalesQuoteAction = createAction({
  auth: bexioAuth,
  name: 'create_sales_quote',
  classification: 'WRITE',
  displayName: 'Create Sales Quote',
  description: 'Create a new product-based sales quote',
  audience: 'human',
  outputSchema: bexioOutputSchemas.quoteOutputSchema,
  aiMetadata: { description: 'Create a new Bexio sales quote (kb_offer) with required user, language, currency, payment type, bank account, tax handling, validity dates, and at least one line-item position (custom, article, text, subtotal, discount, or page-break). Not idempotent: each call creates a separate quote, so guard against duplicates. Requires resolved IDs for contact, currency, taxes, units, and accounts; look these up first if not known.', idempotent: false },
  props: {
    document_nr: Property.ShortText({
      displayName: 'Document Number',
      description: 'Needed only when automatic numbering is off in Bexio.',
      width: 'half',
      required: false,
    }),
    title: Property.ShortText({
      displayName: 'Title',
      required: false,
    }),
    contact_id: Property.Dropdown({ 
      auth: bexioAuth,
      displayName: 'Contact',
      width: 'half',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const contacts = await client.get<Array<{
            id: number;
            contact_type_id: number;
            name_1: string;
            name_2?: string | null;
            nr?: string | null;
          }>>('/2.0/contact');

          return {
            disabled: false,
            options: contacts.map((contact) => {
              const name = contact.name_2
                ? `${contact.name_2} ${contact.name_1}`
                : contact.name_1;
              const label = contact.nr ? `${name} (#${contact.nr})` : name;
              return {
                label,
                value: contact.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load contacts',
            options: [],
          };
        }
      },
    }),
    contact_sub_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Contact Person',
      width: 'half',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const contacts = await client.get<Array<{
            id: number;
            contact_type_id: number;
            name_1: string;
            name_2?: string | null;
            nr?: string | null;
          }>>('/2.0/contact');

          return {
            disabled: false,
            options: contacts.map((contact) => {
              const name = contact.name_2
                ? `${contact.name_2} ${contact.name_1}`
                : contact.name_1;
              const label = contact.nr ? `${name} (#${contact.nr})` : name;
              return {
                label,
                value: contact.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load contacts',
            options: [],
          };
        }
      },
    }),
    user_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'User',
      description: 'Bexio user responsible for the document.',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const users = await client.get<Array<{
            id: number;
            firstname?: string | null;
            lastname?: string | null;
            email: string;
          }>>('/3.0/users');

          return {
            disabled: false,
            options: users.map((user) => {
              const name = user.firstname && user.lastname
                ? `${user.firstname} ${user.lastname}`
                : user.email;
              return {
                label: name,
                value: user.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load users',
            options: [],
          };
        }
      },
    }),
    pr_project_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Project',
      width: 'half',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const projects = await client.get<Array<{
            id: number;
            name: string;
            nr?: string;
          }>>('/2.0/pr_project');

          return {
            disabled: false,
            options: projects.map((project) => ({
              label: project.nr ? `${project.name} (#${project.nr})` : project.name,
              value: project.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load projects',
            options: [],
          };
        }
      },
    }),
    language_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Language',
      width: 'half',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const languages = await client.get<Array<{ id: number; name: string }>>('/2.0/language');

          return {
            disabled: false,
            options: languages.map((lang) => ({
              label: lang.name,
              value: lang.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load languages',
            options: [],
          };
        }
      },
    }),
    bank_account_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Bank Account',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const bankAccounts = await client.get<Array<{
            id: number;
            name: string;
            iban_nr?: string;
            bank_account_nr?: string;
          }>>('/3.0/banking/accounts');

          return {
            disabled: false,
            options: bankAccounts.map((account) => {
              const iban = account.iban_nr || account.bank_account_nr;
              return {
                label: iban ? `${account.name} (${iban})` : account.name,
                value: account.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load bank accounts',
            options: [],
          };
        }
      },
    }),
    currency_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Currency',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const currencies = await client.get<Array<{ id: number; name: string }>>('/currencies');

          return {
            disabled: false,
            options: currencies.map((currency) => ({
              label: currency.name,
              value: currency.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load currencies',
            options: [],
          };
        }
      },
    }),
    payment_type_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Payment Type',
      width: 'half',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const paymentTypes = await client.get<Array<{ id: number; name: string }>>('/2.0/payment_type');

          return {
            disabled: false,
            options: paymentTypes.map((type) => ({
              label: type.name,
              value: type.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load payment types',
            options: [],
          };
        }
      },
    }),
    header: Property.LongText({
      displayName: 'Header Text',
      description: 'Shown above the line items.',
      required: false,
    }),
    footer: Property.LongText({
      displayName: 'Footer Text',
      description: 'Shown below the line items.',
      required: false,
    }),
    mwst_type: Property.StaticDropdown({
      displayName: 'Prices',
      required: true,
      defaultValue: 0,
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Including Tax', value: 0, description: 'Tax in price', icon: 'tag' },
          { label: 'Excluding Tax', value: 1, description: 'Tax on top', icon: 'sliders' },
          { label: 'Tax Exempt', value: 2, description: 'No tax', icon: 'blank' },
        ],
      },
    }),
    mwst_is_net: Property.Checkbox({
      displayName: 'Net Amounts',
      description: 'With Including Tax: add the tax to the total instead.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
    show_position_taxes: Property.Checkbox({
      displayName: 'Show Tax per Line',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
    is_valid_from: Property.ShortText({
      displayName: 'Valid From',
      placeholder: 'YYYY-MM-DD',
      width: 'half',
      required: true,
    }),
    is_valid_until: Property.ShortText({
      displayName: 'Valid Until',
      placeholder: 'YYYY-MM-DD',
      width: 'half',
      required: true,
    }),
    contact_address_manual: Property.LongText({
      displayName: 'Address Override',
      description: 'Empty: the contact address is used.',
      required: false,
    }),
    delivery_address_type: Property.StaticDropdown({
      displayName: 'Delivery Address',
      required: false,
      defaultValue: 0,
      options: {
        disabled: false,
        options: [
          { label: 'Invoice Address', value: 0 },
          { label: 'Custom Address', value: 1 },
        ],
      },
    }),
    delivery_address_manual_text: Property.LongText({
      displayName: 'Custom Delivery Address',
      description: 'Used when Delivery Address is Custom Address.',
      required: false,
    }),
    api_reference: Property.ShortText({
      displayName: 'API Reference',
      description: 'Free reference for integrations.',
      required: false,
    }),
    viewed_by_client_at: Property.DateTime({
      displayName: 'Viewed by Client At',
      required: false,
      advanced: true,
    }),
    kb_terms_of_payment_template_id: Property.Number({
      displayName: 'Payment Terms Template ID',
      required: false,
      advanced: true,
    }),
    template_slug: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Template',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const templates = await client.get<Array<{
            template_slug: string;
            name: string;
            is_default: boolean;
            default_for_document_types: string[];
          }>>('/3.0/document_templates');

          return {
            disabled: false,
            options: templates.map((template) => ({
              label: template.is_default ? `${template.name} (Default)` : template.name,
              value: template.template_slug,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load templates',
            options: [],
          };
        }
      },
    }),
    positionFields: Property.DynamicProperties({
      auth: bexioAuth,
      displayName: 'Line Items',
      required: true,
      refreshers: ['auth'],
      props: async ({ auth }) => {
        let units: Array<{ id: number; name: string }> = [];
        let accounts: Array<{ id: number; account_no: string; name: string }> = [];
        let taxes: Array<{ id: number; name: string; percentage: string }> = [];

        if (auth) {
          try {
            const client = new BexioClient(auth);
            units = await client.get<Array<{ id: number; name: string }>>('/2.0/unit').catch(() => []);
            accounts = await client.get<Array<{ id: number; account_no: string; name: string }>>('/accounts').catch(() => []);
            const taxesResponse = await client.get<Array<{
              id: number;
              name: string;
              value: number;
              display_name?: string;
            }>>('/3.0/taxes?types=sales_tax&scope=active').catch(() => []);
            taxes = taxesResponse.map((tax) => ({
              id: tax.id,
              name: tax.display_name || tax.name,
              percentage: tax.value.toString(),
            }));
          } catch (error) {
            // Ignore error, use empty array as fallback
          }
        }

        const unitOptions = units.map((unit) => ({ label: unit.name, value: unit.id }));
        const accountOptions = accounts.map((acc) => ({ label: `${acc.account_no} - ${acc.name}`, value: acc.id }));
        const taxOptions = taxes.map((tax) => ({ label: `${tax.name} (${tax.percentage}%)`, value: tax.id }));

        return {
          positions: Property.Array({
            displayName: 'Positions',
            required: true,
            properties: {
              type: Property.StaticDropdown({
                displayName: 'Type',
                required: true,
                defaultValue: 'KbPositionCustom',
                options: {
                  disabled: false,
                  options: [
                    { label: 'Custom Position', value: 'KbPositionCustom' },
                    { label: 'Article Position', value: 'KbPositionArticle' },
                    { label: 'Text Position', value: 'KbPositionText' },
                    { label: 'Subtotal Position', value: 'KbPositionSubtotal' },
                    { label: 'Page Break Position', value: 'KbPositionPagebreak' },
                    { label: 'Discount Position', value: 'KbPositionDiscount' },
                  ],
                },
              }),
              amount: Property.ShortText({
                displayName: 'Quantity',
                placeholder: '1',
                required: true,
              }),
              unit_id: unitOptions.length > 0
                ? Property.StaticDropdown({
                    displayName: 'Unit',
                    required: false,
                    options: {
                      disabled: false,
                      options: unitOptions,
                    },
                  })
                : Property.Number({
                    displayName: 'Unit ID',
                    description: 'Units could not be loaded; enter the ID.',
                    required: false,
                  }),
              account_id: accountOptions.length > 0
                ? Property.StaticDropdown({
                    displayName: 'Account',
                    required: false,
                    options: {
                      disabled: false,
                      options: accountOptions,
                    },
                  })
                : Property.Number({
                    displayName: 'Account ID',
                    description: 'Accounts could not be loaded; enter the ID.',
                    required: false,
                  }),
              tax_id: taxOptions.length > 0
                ? Property.StaticDropdown({
                    displayName: 'Tax',
                    required: false,
                    options: {
                      disabled: false,
                      options: taxOptions,
                    },
                  })
                : Property.Number({
                    displayName: 'Tax ID',
                    description: 'Taxes could not be loaded; enter the ID.',
                    required: false,
                  }),
              text: Property.LongText({
                displayName: 'Description',
                required: false,
              }),
              unit_price: Property.ShortText({
                displayName: 'Unit Price',
                placeholder: '100.00',
                required: false,
              }),
              discount_in_percent: Property.ShortText({
                displayName: 'Discount',
                description: 'Percent off this line.',
                required: false,
              }),
              parent_id: Property.Number({
                displayName: 'Parent Line ID',
                required: false,
              }),
            },
          }),
        };
      },
    }),
  },
  propertyGroups: [
    { key: 'document', display: 'section', label: 'Document', icon: 'file', props: ['contact_id', 'contact_sub_id', 'title', 'document_nr', 'pr_project_id', 'user_id'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['is_valid_from', 'is_valid_until'] },
    { key: 'payment', display: 'section', label: 'Payment', icon: 'sliders', props: ['currency_id', 'payment_type_id', 'language_id', 'bank_account_id', 'template_slug'] },
    { key: 'tax', display: 'section', label: 'Tax', icon: 'tag', props: ['mwst_type', 'mwst_is_net', 'show_position_taxes'] },
    { key: 'items', display: 'section', label: 'Line Items', icon: 'file', props: ['positionFields'] },
    { key: 'delivery', display: 'section', label: 'Delivery', icon: 'send', props: ['delivery_address_type', 'delivery_address_manual_text'] },
    { key: 'texts', display: 'section', label: 'Texts', icon: 'text', props: ['header', 'footer', 'contact_address_manual', 'api_reference'] },
  ],
  async run(context) {
    const client = new BexioClient(context.auth);
    const props = context.propsValue;

    const requestBody: Record<string, unknown> = {
      user_id: props['user_id'],
      language_id: props['language_id'],
      bank_account_id: props['bank_account_id'],
      currency_id: props['currency_id'],
      payment_type_id: props['payment_type_id'],
      mwst_type: props['mwst_type'],
      is_valid_from: props['is_valid_from'],
      is_valid_until: props['is_valid_until'],
    };

    if (props['document_nr']) {
      requestBody['document_nr'] = props['document_nr'];
    }
    if (props['title'] !== undefined) {
      requestBody['title'] = props['title'] || null;
    }
    if (props['contact_id']) {
      requestBody['contact_id'] = props['contact_id'];
    }
    if (props['contact_sub_id']) {
      requestBody['contact_sub_id'] = props['contact_sub_id'];
    }
    if (props['pr_project_id']) {
      requestBody['pr_project_id'] = props['pr_project_id'];
    }
    if (props['header']) {
      requestBody['header'] = props['header'];
    }
    if (props['footer']) {
      requestBody['footer'] = props['footer'];
    }
    if (props['mwst_is_net'] !== undefined) {
      requestBody['mwst_is_net'] = props['mwst_is_net'];
    }
    if (props['show_position_taxes'] !== undefined) {
      requestBody['show_position_taxes'] = props['show_position_taxes'];
    }
    if (props['contact_address_manual']) {
      requestBody['contact_address_manual'] = props['contact_address_manual'];
    }
    if (props['delivery_address_type'] !== undefined) {
      requestBody['delivery_address_type'] = props['delivery_address_type'];
    }
    if (props['delivery_address_manual_text']) {
      requestBody['delivery_address_manual'] = props['delivery_address_manual_text'];
    }
    if (props['api_reference']) {
      requestBody['api_reference'] = props['api_reference'];
    }
    if (props['viewed_by_client_at']) {
      requestBody['viewed_by_client_at'] = props['viewed_by_client_at'];
    }
    if (props['kb_terms_of_payment_template_id']) {
      requestBody['kb_terms_of_payment_template_id'] = props['kb_terms_of_payment_template_id'];
    }
    if (props['template_slug']) {
      requestBody['template_slug'] = props['template_slug'];
    }

    const positionFields = props['positionFields'] as Record<string, unknown>;
    if (positionFields && positionFields['positions'] && Array.isArray(positionFields['positions'])) {
      requestBody['positions'] = (positionFields['positions'] as Array<Record<string, unknown>>).map((position) => {
        const pos: Record<string, unknown> = {
          type: position['type'] || 'KbPositionCustom',
        };

        if (position['amount']) {
          pos['amount'] = position['amount'];
        }
        if (position['unit_id']) {
          pos['unit_id'] = position['unit_id'];
        }
        if (position['account_id']) {
          pos['account_id'] = position['account_id'];
        }
        if (position['tax_id']) {
          pos['tax_id'] = position['tax_id'];
        }
        if (position['text']) {
          pos['text'] = position['text'];
        }
        if (position['unit_price']) {
          pos['unit_price'] = position['unit_price'];
        }
        if (position['discount_in_percent']) {
          pos['discount_in_percent'] = position['discount_in_percent'];
        }
        if (position['parent_id']) {
          pos['parent_id'] = position['parent_id'];
        }

        return pos;
      });
    }

    const response = await client.post('/2.0/kb_offer', requestBody);

    return response;
  },
});

