import { createAction, Property } from '@activepieces/pieces-framework';
import { squareAuth } from '../auth';
import { squareIdempotency } from '../common/idempotency';
import { squareOps } from '../common/operations';
import { squareProps } from '../common/props';
import { squareOutputSchemas } from '../output-schemas';

export const createCatalogItemAction = createAction({
  name: 'create_catalog_item',
  classification: 'WRITE',
  auth: squareAuth,
  displayName: 'Create Catalog Item',
  description: 'Adds a product or service with one price to the Square catalog.',
  audience: 'human',
  aiMetadata: {
    description: 'Creates a catalog item with one variation; agents use Create Catalog Item (by ID). A retried step returns the same item instead of repeating the write, and identical calls within one run (for example a loop with the same input) count as one; set Idempotency Key (for example to the loop item) to keep them separate. A new run writes again.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'item', display: 'section', label: 'Item', icon: 'tag', props: ['name', 'description', 'category_id'] },
    { key: 'price', display: 'section', label: 'Price', icon: 'sliders', props: ['variation_name', 'price', 'currency', 'sku'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name', placeholder: 'Latte', required: true }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    category_id: squareProps.category({ required: false }),
    variation_name: Property.ShortText({ displayName: 'Variation Name', description: 'Defaults to "Regular".', required: false }),
    price: Property.ShortText({ displayName: 'Price', description: 'Leave empty to set the price at checkout.', placeholder: '12.50', width: 'half', required: false }),
    currency: Property.ShortText({ displayName: 'Currency', description: 'Empty: your main location\'s currency.', placeholder: 'USD', width: 'half', required: false }),
    sku: Property.ShortText({ displayName: 'SKU', required: false }),
    idempotency_key: squareProps.idempotencyKey(),
  },
  outputSchema: squareOutputSchemas.catalogItem,
  async run(context) {
    const { idempotency_key: _ignored, ...input } = context.propsValue;
    return squareIdempotency.execute({ context, action: 'create_catalog_item', input, send: ({ idempotencyKey }) => squareOps.createCatalogItem({ auth: context.auth, props: context.propsValue, idempotencyKey }) });
  },
});
