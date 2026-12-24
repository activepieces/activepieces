import { DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { bokioAuth } from './auth';
import { bokioClient } from './client';

function unitTypeDropdown({ required, description }: { required: boolean; description?: string }) {
  return Property.StaticDropdown({
    displayName: 'Unit Type',
    description: description ?? 'Unit type for the item',
    required,
    options: { options: UNIT_TYPE_OPTIONS },
  });
}

function customUnitText() {
  return Property.ShortText({
    displayName: 'Custom Unit',
    placeholder: 'e.g. box',
    description: 'Unit text, up to 25 characters. Only with Unit Type Custom.',
    required: false,
  });
}

function productTypeDropdown({ required, description }: { required: boolean; description?: string }) {
  return Property.StaticDropdown({
    displayName: 'Product Type',
    description: description ?? 'Goods or services',
    required,
    options: { options: PRODUCT_TYPE_OPTIONS },
  });
}

function itemTypeDropdown({ description }: { description: string }) {
  return Property.StaticDropdown({
    displayName: 'Item Type',
    description,
    required: true,
    options: { options: ITEM_TYPE_OPTIONS },
  });
}

function aiLineItemProps() {
  return {
    itemType: itemTypeDropdown({
      description:
        'salesItem = a priced line; descriptionOnlyItem = a text-only line (only description is used).',
    }),
    description: Property.ShortText({
      displayName: 'Description',
      description:
        'Line text. Optional only for a salesItem with a Saved Item ID.',
      required: false,
    }),
    itemId: Property.ShortText({
      displayName: 'Saved Item ID',
      placeholder: 'e.g. 3fa85f64-5717-4562-b3fc-2c963f66afa6',
      description:
        'UUID from List Items. Its text, type, unit and VAT replace yours.',
      required: false,
    }),
    productType: productTypeDropdown({ required: false, description: AGENT_SALES_LINE_RULE }),
    unitType: unitTypeDropdown({ required: false }),
    customUnitType: customUnitText(),
    quantity: Property.Number({
      displayName: 'Quantity',
      description: 'Required for a salesItem.',
      required: false,
    }),
    unitPrice: Property.Number({
      displayName: 'Unit Price',
      description: AGENT_UNIT_PRICE_RULE,
      required: false,
    }),
    taxRate: Property.Number({
      displayName: 'Tax Rate',
      description: 'VAT percent. Required for a salesItem without a Saved Item ID.',
      required: false,
    }),
  };
}

function pageProps() {
  return {
    page: Property.Number({
      displayName: 'Page',
      description: 'Page number, starting at 1. Defaults to 1.',
      required: false,
    }),
    pageSize: Property.Number({
      displayName: 'Page Size',
      description: 'Results per page, 1 to 100. Defaults to 25.',
      required: false,
    }),
  };
}

function draftLabel({
  invoice,
  id,
  customer,
}: {
  invoice: Record<string, unknown>;
  id: string;
  customer: unknown;
}): string {
  const total = invoice['totalAmount'];
  const reference = invoice['orderNumberReference'];
  return [
    typeof customer === 'string' ? customer : 'No customer',
    typeof invoice['invoiceDate'] === 'string' ? invoice['invoiceDate'] : undefined,
    typeof total === 'number' ? `${total} ${String(invoice['currency'] ?? '')}`.trim() : undefined,
    typeof reference === 'string' && reference.length > 0 ? `order ${reference}` : undefined,
    `ID ${id.slice(0, 8)}`,
  ]
    .filter((part) => part !== undefined)
    .join(' · ');
}

function isTextOnly(itemType: unknown): boolean {
  return itemType === undefined || itemType === null || itemType === 'descriptionOnlyItem' || itemType === 'text';
}

function draftsCutPlaceholder(shown: number): string {
  return `First ${shown} drafts shown; for another one, map its invoice ID`;
}

export const invoiceIdDropdown = Property.Dropdown({
  auth: bokioAuth,
  displayName: 'Invoice',
  description: 'Select a draft invoice',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Connect your Bokio account first',
      };
    }
    const options: { label: string; value: string }[] = [];
    try {
      let page = 1;
      let totalPages = 1;
      const stopAt = Date.now() + DROPDOWN_BUDGET_MS;
      do {
        const body = await bokioClient.request<unknown>({
          auth: auth.props,
          method: HttpMethod.GET,
          path: '/invoices',
          operation: 'list invoices',
          timeoutMs: Math.max(1_000, stopAt - Date.now()),
          queryParams: bokioClient.listParams({
            page,
            pageSize: 100,
            query: 'status==draft',
          }),
        });
        const result = bokioClient.normalizePage<unknown>(body);
        for (const invoice of result.items) {
          if (bokioClient.isRecord(invoice) && typeof invoice['id'] === 'string') {
            const customer = bokioClient.isRecord(invoice['customerRef'])
              ? invoice['customerRef']['name']
              : undefined;
            options.push({
              label: draftLabel({ invoice, id: invoice['id'], customer }),
              value: invoice['id'],
            });
          }
        }
        totalPages = result.totalPages;
        page += 1;
      } while (page <= totalPages && page <= MAX_DROPDOWN_PAGES && Date.now() < stopAt - DROPDOWN_PAGE_RESERVE_MS);
      return {
        disabled: false,
        options,
        ...(page <= totalPages
          ? { placeholder: draftsCutPlaceholder(options.length) }
          : {}),
      };
    } catch (error) {
      if (options.length > 0) {
        return { disabled: false, options, placeholder: draftsCutPlaceholder(options.length) };
      }
      return {
        disabled: true,
        options: [],
        placeholder: error instanceof Error ? error.message : 'Could not load invoices',
      };
    }
  },
});

export const lineItemsProps = Property.DynamicProperties({
  auth: bokioAuth,
  displayName: 'Item Details',
  description: 'Configure item details based on item type',
  required: false,
  refreshers: ['itemType'],
  props: async ({ itemType }) => {
    const properties: DynamicPropsValue = {
      description: Property.ShortText({
        displayName: 'Description',
        description: itemType === 'salesItem' ? 'Line text. Optional only with a Saved Item ID.' : 'Line text',
        required: isTextOnly(itemType),
      }),
    };
    if (!isTextOnly(itemType)) {
      properties['itemRefId'] = Property.ShortText({
        displayName: 'Saved Item ID',
        placeholder: 'e.g. 3fa85f64-5717-4562-b3fc-2c963f66afa6',
        description: 'UUID from List Items. Its text, type, unit and VAT replace yours.',
        required: false,
      });
      properties['productType'] = productTypeDropdown({ required: false, description: SALES_LINE_RULE });
      properties['unitType'] = unitTypeDropdown({ required: false });
      properties['customUnitType'] = customUnitText();
      properties['quantity'] = Property.Number({
        displayName: 'Quantity',
        description: 'Quantity of the item',
        required: itemType === 'salesItem',
        defaultValue: 1,
      });
      properties['unitPrice'] = Property.Number({
        displayName: 'Unit Price',
        description: UNIT_PRICE_RULE,
        required: false,
      });
      properties['taxRate'] = Property.Number({
        displayName: 'Tax Rate',
        description: 'VAT percent. Required without a Saved Item ID.',
        required: false,
      });
    }
    return properties;
  },
});

export const itemDetailsProps = Property.DynamicProperties({
  auth: bokioAuth,
  displayName: 'Item Details',
  description: 'Configure item details based on item type',
  required: false,
  refreshers: ['itemType'],
  props: async ({ itemType }) => {
    const properties: DynamicPropsValue = {
      description: Property.ShortText({
        displayName: 'Description',
        description: 'Item name/description, 1 to 500 characters',
        required: true,
      }),
    };
    if (!isTextOnly(itemType)) {
      const required = itemType === 'salesItem';
      properties['productType'] = productTypeDropdown({ required });
      properties['unitType'] = unitTypeDropdown({ required });
      properties['customUnitType'] = customUnitText();
      properties['unitPrice'] = Property.Number({
        displayName: 'Unit Price',
        description: 'Price per unit excluding VAT',
        required,
      });
      properties['taxRate'] = Property.Number({
        displayName: 'Tax Rate',
        description: 'VAT percent, for example 25',
        required,
      });
    }
    return properties;
  },
});

const MAX_DROPDOWN_PAGES = 20;

const DROPDOWN_BUDGET_MS = 45_000;

const DROPDOWN_PAGE_RESERVE_MS = 20_000;

const SALES_LINE_RULE = 'Goods or services. Required without a Saved Item ID.';

const AGENT_SALES_LINE_RULE = 'Goods or services. Required for a salesItem without a Saved Item ID.';

const UNIT_PRICE_RULE = 'Excl. VAT. Required, or empty to use the price of the saved item.';

const AGENT_UNIT_PRICE_RULE = 'Excl. VAT. Required for a salesItem; empty uses the saved item price.';

const PRODUCT_TYPE_OPTIONS = [
  { label: 'Goods', value: 'goods' },
  { label: 'Services', value: 'services' },
];

const ITEM_TYPE_OPTIONS = [
  { label: 'Sales Item', value: 'salesItem' },
  { label: 'Description Only Item', value: 'descriptionOnlyItem' },
];

const UNIT_TYPE_OPTIONS = [
  { label: 'Unspecified', value: 'unspecified' },
  { label: 'Piece', value: 'piece' },
  { label: 'Hour', value: 'hour' },
  { label: 'Day', value: 'day' },
  { label: 'Month', value: 'month' },
  { label: 'Kilogram', value: 'kilogram' },
  { label: 'Gram', value: 'gram' },
  { label: 'Liter', value: 'liter' },
  { label: 'Meter', value: 'meter' },
  { label: 'Centimeter', value: 'centimeter' },
  { label: 'Millimeter', value: 'millimeter' },
  { label: 'Meter Squared', value: 'meterSquared' },
  { label: 'Meter Cubic', value: 'meterCubic' },
  { label: 'Mile', value: 'mile' },
  { label: 'Kilometer', value: 'kilometer' },
  { label: 'Gigabyte', value: 'gigabyte' },
  { label: 'Hectar', value: 'hectar' },
  { label: 'Words', value: 'words' },
  { label: 'Year', value: 'year' },
  { label: 'Week', value: 'week' },
  { label: 'Minute', value: 'minute' },
  { label: 'Megabyte', value: 'megabyte' },
  { label: 'Ton', value: 'ton' },
  { label: 'Custom', value: 'custom' },
];

export const bokioProps = {
  unitTypeDropdown,
  customUnitText,
  productTypeDropdown,
  itemTypeDropdown,
  aiLineItemProps,
  pageProps,
};
