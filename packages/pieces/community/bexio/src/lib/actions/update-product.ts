import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioCommonProps } from '../common/props';
import { bexioOutputSchemas } from '../common/output-schemas';

export const updateProductAction = createAction({
  auth: bexioAuth,
  name: 'update_product',
  classification: 'WRITE',
  displayName: 'Update Product',
  description: 'Update an existing product or service',
  audience: 'human',
  outputSchema: bexioOutputSchemas.itemOutputSchema,
  aiMetadata: { description: 'Updates fields on an existing Bexio product/article (codes, names, prices, tax, unit, stock, dimensions, accounts) identified by its article id; only supplied fields change. Use to modify a known product; locate the article id with Find Product first. Idempotent: re-sending the same values converges to the same product state.', idempotent: true },
  props: {
    article_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Product',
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
          const articles = await client.get<Array<{
            id: number;
            intern_code?: string;
            intern_name: string;
            article_type_id?: number;
          }>>('/2.0/article');

          return {
            disabled: false,
            options: articles.map((article) => {
              const label = article.intern_code
                ? `${article.intern_name} (${article.intern_code})`
                : article.intern_name;
              return {
                label,
                value: article.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load products',
            options: [],
          };
        }
      },
    }),
    user_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'User',
      description: 'Bexio user responsible for the product.',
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
    intern_code: Property.ShortText({
      displayName: 'Product Code',
      placeholder: 'P-1001',
      required: false,
      width: 'half',
    }),
    intern_name: Property.ShortText({
      displayName: 'Product Name',
      required: false,
      width: 'half',
    }),
    intern_description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    contact_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Contact',
      description: 'Supplier or customer linked to the product.',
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
    deliverer_code: Property.ShortText({
      displayName: 'Supplier Code',
      required: false,
      width: 'half',
    }),
    deliverer_name: Property.ShortText({
      displayName: 'Supplier Name',
      required: false,
      width: 'half',
    }),
    deliverer_description: Property.LongText({
      displayName: 'Supplier Description',
      required: false,
    }),
    purchase_price: Property.ShortText({
      displayName: 'Purchase Price',
      placeholder: '12.50',
      required: false,
      width: 'half',
    }),
    sale_price: Property.ShortText({
      displayName: 'Sale Price',
      placeholder: '19.90',
      required: false,
      width: 'half',
    }),
    purchase_total: Property.Number({
      displayName: 'Purchase Total',
      required: false,
      width: 'half',
    }),
    sale_total: Property.Number({
      displayName: 'Sale Total',
      required: false,
      width: 'half',
    }),
    currency_id: {
      ...bexioCommonProps.currency({
        displayName: 'Currency',
        required: false,
      }),
      width: 'half',
    },
    tax_income_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Sales Tax',
      required: false,
      width: 'half',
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
          const taxes = await client.get<Array<{
            id: number;
            name: string;
            value: number;
            display_name?: string;
            type?: string;
          }>>('/3.0/taxes');

          return {
            disabled: false,
            options: taxes
              .filter((tax) => tax.type === 'sales_tax' || !tax.type)
              .map((tax) => ({
                label: tax.display_name || tax.name,
                value: tax.id,
              })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load taxes',
            options: [],
          };
        }
      },
    }),
    tax_expense_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Purchase Tax',
      required: false,
      width: 'half',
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
          const taxes = await client.get<Array<{
            id: number;
            name: string;
            value: number;
            display_name?: string;
            type?: string;
          }>>('/3.0/taxes');

          return {
            disabled: false,
            options: taxes
              .filter((tax) => tax.type === 'pre_tax' || !tax.type)
              .map((tax) => ({
                label: tax.display_name || tax.name,
                value: tax.id,
              })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load taxes',
            options: [],
          };
        }
      },
    }),
    unit_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Unit',
      required: false,
      width: 'half',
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
          const units = await client.get<Array<{ id: number; name: string }>>('/2.0/unit');

          return {
            disabled: false,
            options: units.map((unit) => ({
              label: unit.name,
              value: unit.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load units',
            options: [],
          };
        }
      },
    }),
    is_stock: Property.Checkbox({
      displayName: 'Stock Item',
      description: 'Ignored: Bexio sets this only when a product is created.',
      required: false,
      advanced: true,
    }),
    stock_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Stock Location',
      required: false,
      width: 'half',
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
          const stocks = await client.get<Array<{ id: number; name: string }>>('/2.0/stock').catch(() => []);

          return {
            disabled: false,
            options: stocks.map((stock) => ({
              label: stock.name,
              value: stock.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load stock locations',
            options: [],
          };
        }
      },
    }),
    stock_place_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Stock Area',
      required: false,
      width: 'half',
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
          const stockPlaces = await client.get<Array<{ id: number; name: string }>>('/2.0/stock_place').catch(() => []);

          return {
            disabled: false,
            options: stockPlaces.map((place) => ({
              label: place.name,
              value: place.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load stock areas',
            options: [],
          };
        }
      },
    }),
    stock_nr: Property.Number({
      displayName: 'Stock Quantity',
      description: 'Only settable while the product has no stock bookings.',
      required: false,
    }),
    stock_min_nr: Property.Number({
      displayName: 'Minimum Stock',
      required: false,
    }),
    width: Property.Number({
      displayName: 'Width',
      required: false,
      advanced: true,
    }),
    height: Property.Number({
      displayName: 'Height',
      required: false,
      advanced: true,
    }),
    weight: Property.Number({
      displayName: 'Weight',
      required: false,
      advanced: true,
    }),
    volume: Property.Number({
      displayName: 'Volume',
      required: false,
      advanced: true,
    }),
    remarks: Property.LongText({
      displayName: 'Remarks',
      required: false,
      advanced: true,
    }),
    delivery_price: Property.Number({
      displayName: 'Delivery Price',
      required: false,
      advanced: true,
    }),
    article_group_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Product Group',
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
          const groups = await client.get<Array<{ id: number; name: string }>>('/2.0/article_group').catch(() => []);

          return {
            disabled: false,
            options: groups.map((group) => ({
              label: group.name,
              value: group.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load article groups',
            options: [],
          };
        }
      },
    }),
    account_id: {
      ...bexioCommonProps.account({
        displayName: 'Revenue Account',
        required: false,
      }),
      width: 'half',
    },
    expense_account_id: {
      ...bexioCommonProps.account({
        displayName: 'Expense Account',
        required: false,
      }),
      width: 'half',
    },
    emptyFieldsNote: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.TIP,
    }),
  },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Product to Update', icon: 'tag', props: ['article_id', 'emptyFieldsNote'] },
    { key: 'product', display: 'section', label: 'Product', icon: 'tag', props: ['intern_code', 'intern_name', 'intern_description', 'user_id'] },
    { key: 'pricing', display: 'section', label: 'Pricing', icon: 'sliders', props: ['purchase_price', 'sale_price', 'purchase_total', 'sale_total', 'tax_expense_id', 'tax_income_id', 'currency_id', 'unit_id'] },
    { key: 'stock', display: 'section', label: 'Stock', icon: 'inbox', props: ['stock_id', 'stock_place_id', 'stock_nr', 'stock_min_nr'] },
    { key: 'supplier', display: 'section', label: 'Supplier', icon: 'users', props: ['contact_id', 'deliverer_code', 'deliverer_name', 'deliverer_description'] },
    { key: 'accounting', display: 'section', label: 'Accounting', icon: 'file', props: ['account_id', 'expense_account_id', 'article_group_id'] },
  ],
  async run({ auth, propsValue }) {
    const client = new BexioClient(auth);
    const props = propsValue;
    const articleId = props['article_id'] as number;

    const requestBody: Record<string, unknown> = {};

    if (isSet(props['user_id'])) {
      requestBody['user_id'] = props['user_id'];
    }
    if (isSet(props['intern_code'])) {
      requestBody['intern_code'] = props['intern_code'];
    }
    if (isSet(props['intern_name'])) {
      requestBody['intern_name'] = props['intern_name'];
    }
    if (isSet(props['intern_description'])) {
      requestBody['intern_description'] = props['intern_description'];
    }
    if (isSet(props['contact_id'])) {
      requestBody['contact_id'] = props['contact_id'];
    }
    if (isSet(props['deliverer_code'])) {
      requestBody['deliverer_code'] = props['deliverer_code'];
    }
    if (isSet(props['deliverer_name'])) {
      requestBody['deliverer_name'] = props['deliverer_name'];
    }
    if (isSet(props['deliverer_description'])) {
      requestBody['deliverer_description'] = props['deliverer_description'];
    }
    if (isSet(props['purchase_price'])) {
      requestBody['purchase_price'] = props['purchase_price'];
    }
    if (isSet(props['sale_price'])) {
      requestBody['sale_price'] = props['sale_price'];
    }
    if (isSet(props['purchase_total'])) {
      requestBody['purchase_total'] = props['purchase_total'];
    }
    if (isSet(props['sale_total'])) {
      requestBody['sale_total'] = props['sale_total'];
    }
    if (isSet(props['currency_id'])) {
      requestBody['currency_id'] = props['currency_id'];
    }
    if (isSet(props['tax_income_id'])) {
      requestBody['tax_income_id'] = props['tax_income_id'];
    }
    if (isSet(props['tax_expense_id'])) {
      requestBody['tax_expense_id'] = props['tax_expense_id'];
    }
    if (isSet(props['unit_id'])) {
      requestBody['unit_id'] = props['unit_id'];
    }
    if (isSet(props['stock_id'])) {
      requestBody['stock_id'] = props['stock_id'];
    }
    if (isSet(props['stock_place_id'])) {
      requestBody['stock_place_id'] = props['stock_place_id'];
    }
    if (props['stock_nr'] !== undefined) {
      requestBody['stock_nr'] = props['stock_nr'];
    }
    if (props['stock_min_nr'] !== undefined) {
      requestBody['stock_min_nr'] = props['stock_min_nr'];
    }
    if (isSet(props['width'])) {
      requestBody['width'] = props['width'];
    }
    if (isSet(props['height'])) {
      requestBody['height'] = props['height'];
    }
    if (isSet(props['weight'])) {
      requestBody['weight'] = props['weight'];
    }
    if (isSet(props['volume'])) {
      requestBody['volume'] = props['volume'];
    }
    if (isSet(props['remarks'])) {
      requestBody['remarks'] = props['remarks'];
    }
    if (isSet(props['delivery_price'])) {
      requestBody['delivery_price'] = props['delivery_price'];
    }
    if (isSet(props['article_group_id'])) {
      requestBody['article_group_id'] = props['article_group_id'];
    }
    if (isSet(props['account_id'])) {
      requestBody['account_id'] = props['account_id'];
    }
    if (isSet(props['expense_account_id'])) {
      requestBody['expense_account_id'] = props['expense_account_id'];
    }

    const response = await client.post<{
      id: number;
      intern_code: string;
      intern_name: string;
    }>(`/2.0/article/${articleId}`, requestBody);

    return response;
  },
});

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}
