import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { XERO_URLS, xeroApi, xeroInput } from '../common/client';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroUpsertItem = createAction({
  auth: xeroAuth,
  name: 'xero_upsert_item',
  classification: 'WRITE',
  displayName: 'Create or Update Item',
  description: 'Creates a product or service item, or updates the item that already has this code.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates or updates a Xero item (product or service) keyed by its Item Code, with sales and purchase prices, account codes and tax types; set an Inventory Asset Account Code and a COGS Account Code to make it a tracked inventory item. When updating, pass every sales or purchase price, account and tax field you want to keep, because Xero replaces each details block as a whole. Use Find Item to read an item. Idempotent on the code: Xero updates the item that already has this code instead of creating a duplicate.',
    idempotent: true,
  },
  outputSchema: xeroOutputSchemas.item,
  propertyGroups: [
    { key: 'item', display: 'section', label: 'Item', icon: 'tag', props: ['tenant_id', 'info', 'code', 'name', 'is_sold', 'is_purchased'] },
    { key: 'sales', display: 'section', label: 'Sales', icon: 'send', props: ['description', 'sales_unit_price', 'sales_account_code', 'sales_tax_type'] },
    {
      key: 'purchase',
      display: 'section',
      label: 'Purchase',
      icon: 'inbox',
      props: ['purchase_description', 'purchase_unit_price', 'purchase_account_code', 'purchase_tax_type'],
    },
    { key: 'inventory', display: 'section', label: 'Inventory Tracking', icon: 'sliders', props: ['cogs_account_code', 'inventory_asset_account_code'] },
  ],
  props: {
    tenant_id: props.tenant_id,
    info: Property.MarkDown({
      value: 'Updating an item replaces its whole Sales block and Purchase block, so fill every field you want to keep in a block you change.',
      variant: MarkdownVariant.WARNING,
    }),
    code: Property.ShortText({ displayName: 'Item Code', description: 'Unique code, up to 30 characters.', placeholder: 'WIDGET-01', required: true, width: 'half' }),
    name: Property.ShortText({ displayName: 'Name', description: 'Up to 50 characters.', required: false, width: 'half' }),
    description: Property.LongText({ displayName: 'Sales Description', required: false }),
    purchase_description: Property.LongText({ displayName: 'Purchase Description', required: false }),
    is_sold: Property.Checkbox({ displayName: 'Is Sold', description: 'The item can be sold.', required: false }),
    is_purchased: Property.Checkbox({ displayName: 'Is Purchased', description: 'The item can be bought.', required: false }),
    sales_unit_price: Property.Number({ displayName: 'Sales Unit Price', description: 'Up to 4 decimal places.', required: false, width: 'half' }),
    sales_account_code: Property.ShortText({ displayName: 'Sales Account Code', description: 'Revenue account code, from List Accounts.', placeholder: '200', required: false, width: 'half' }),
    sales_tax_type: Property.ShortText({ displayName: 'Sales Tax Type', description: 'From List Tax Rates.', placeholder: 'OUTPUT', required: false }),
    purchase_unit_price: Property.Number({ displayName: 'Purchase Unit Price', description: 'Up to 4 decimal places.', required: false }),
    purchase_account_code: Property.ShortText({ displayName: 'Purchase Account Code', description: 'Expense account code, from List Accounts.', placeholder: '400', required: false }),
    purchase_tax_type: Property.ShortText({ displayName: 'Purchase Tax Type', description: 'From List Tax Rates.', placeholder: 'INPUT', required: false }),
    cogs_account_code: Property.ShortText({ displayName: 'COGS Account Code', description: 'Needed for tracked inventory items.', required: false }),
    inventory_asset_account_code: Property.ShortText({
      displayName: 'Inventory Asset Account Code',
      description: 'Setting it makes this a tracked inventory item.',
      required: false,
    }),
  },
  async run(context) {
    const values = context.propsValue;
    const code = xeroInput.requiredText({ value: values.code, field: 'Item Code' });
    const text = (value: unknown) => xeroInput.trimmedOrUndefined({ value });
    const salesPrice = xeroInput.optionalDecimal({ value: values.sales_unit_price, field: 'Sales Unit Price', maxDecimals: 4 });
    const purchasePrice = xeroInput.optionalDecimal({ value: values.purchase_unit_price, field: 'Purchase Unit Price', maxDecimals: 4 });
    const inventoryAccount = text(values.inventory_asset_account_code);
    const cogsAccount = text(values.cogs_account_code);
    if (inventoryAccount && !cogsAccount) {
      throw new Error('A tracked inventory item needs a COGS Account Code as well as the Inventory Asset Account Code.');
    }
    const salesDetails = {
      ...(salesPrice !== undefined ? { UnitPrice: salesPrice } : {}),
      ...(text(values.sales_account_code) ? { AccountCode: text(values.sales_account_code) } : {}),
      ...(text(values.sales_tax_type) ? { TaxType: text(values.sales_tax_type) } : {}),
    };
    const purchaseDetails = {
      ...(purchasePrice !== undefined ? { UnitPrice: purchasePrice } : {}),
      ...(text(values.purchase_account_code) ? { AccountCode: text(values.purchase_account_code) } : {}),
      ...(cogsAccount ? { COGSAccountCode: cogsAccount } : {}),
      ...(text(values.purchase_tax_type) ? { TaxType: text(values.purchase_tax_type) } : {}),
    };
    const item = {
      Code: code,
      ...(text(values.name) ? { Name: text(values.name) } : {}),
      ...(text(values.description) ? { Description: text(values.description) } : {}),
      ...(text(values.purchase_description) ? { PurchaseDescription: text(values.purchase_description) } : {}),
      ...(typeof values.is_sold === 'boolean' ? { IsSold: values.is_sold } : {}),
      ...(typeof values.is_purchased === 'boolean' ? { IsPurchased: values.is_purchased } : {}),
      ...(Object.keys(salesDetails).length > 0 ? { SalesDetails: salesDetails } : {}),
      ...(Object.keys(purchaseDetails).length > 0 ? { PurchaseDetails: purchaseDetails } : {}),
      ...(inventoryAccount ? { InventoryAssetAccountCode: inventoryAccount, IsTrackedAsInventory: true } : {}),
    };
    const body = await xeroApi.request<unknown>({
      accessToken: context.auth.access_token,
      tenantId: values.tenant_id,
      method: HttpMethod.POST,
      url: `${XERO_URLS.api}/Items`,
      queryParams: { unitdp: '4' },
      body: { Items: [item] },
      operation: 'create or update item',
    });
    return xeroApi.firstRecord({ body, key: 'Items', operation: 'create or update item' });
  },
});
