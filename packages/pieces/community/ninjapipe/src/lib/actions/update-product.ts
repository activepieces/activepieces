import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { ninjapipeAuth } from '../auth';
import { ninjapipeClient } from '../common/client';
import { ninjapipeFields } from '../common/fields';
import { ninjapipeProps } from '../common/props';
import { ninjapipeSchemas } from '../output-schemas';

export const updateProduct = createAction({
  auth: ninjapipeAuth,
  name: 'update_product',
  classification: 'WRITE',
  displayName: 'Update Product',
  description: 'Updates a product. Fields left blank keep their value; use Clear Fields to empty them.',
  audience: 'both',
  aiMetadata: {
    description: 'Update a NinjaPipe product by ID. Only filled fields change and Clear Fields empties fields. Re-running with the same input gives the same result.',
    idempotent: true,
  },
  outputSchema: ninjapipeSchemas.product,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Product to Update', icon: 'tag', props: ['productId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['updateInfo', 'name', 'sku', 'category', 'description', 'status'] },
    { key: 'pricing', display: 'section', label: 'Pricing', icon: 'sliders', props: ['price', 'cost', 'currency'] },
  ],
  props: {
    productId: ninjapipeProps.productRequired(),
    updateInfo: ninjapipeProps.updateInfo(),
    name: Property.ShortText({ displayName: 'Name', required: false }),
    sku: Property.ShortText({ displayName: 'SKU', required: false, width: 'half' }),
    category: Property.ShortText({ displayName: 'Category', required: false, width: 'half' }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    status: Property.ShortText({ displayName: 'Status', placeholder: 'Active', required: false }),
    price: Property.Number({ displayName: 'Price', required: false, width: 'half' }),
    cost: Property.Number({ displayName: 'Cost', required: false, width: 'half' }),
    currency: Property.ShortText({ displayName: 'Currency', description: 'Three-letter currency code.', placeholder: 'EUR', required: false }),
    clearFields: ninjapipeProps.clearFields({ fields: { sku: 'SKU', description: 'Description', currency: 'Currency', status: 'Status', category: 'Category' } }),
  },
  async run(context) {
    const auth = ninjapipeClient.readAuth(context.auth);
    const p = context.propsValue;
    const path = `/products/${ninjapipeClient.pathId({ value: p.productId, field: 'Product' })}`;
    const changes = ninjapipeFields.compact({
      name: p.name,
      sku: p.sku,
      price: ninjapipeFields.toNumber({ value: p.price, field: 'Price' }),
      cost: ninjapipeFields.toNumber({ value: p.cost, field: 'Cost' }),
      description: p.description,
      currency: p.currency,
      status: p.status,
      category: p.category,
    });
    const body = ninjapipeFields.requireChanges({ body: ninjapipeFields.withClears({ body: changes, clear: p.clearFields }), what: 'product' });
    return ninjapipeClient.sendRecord({ auth, method: HttpMethod.PUT, path, body, operation: 'update product' });
  },
});
