import { createAction, Property } from '@activepieces/pieces-framework';
import { bigcommerceAuth } from '../common/auth';
import { bigCommerceAuth } from '../common/constants';
import { bigCommerceApiService, BigCommerceRecord } from '../common/requests';
import { findOrCreateProductOutputSchema } from '../common/schemas';
import { createOrFind, parseOptionalIdList, requiredText } from '../common/shared-runs';

export const findOrCreateProduct = createAction({
  auth: bigcommerceAuth,
  name: 'findOrCreateProduct',
  classification: 'WRITE',
  displayName: 'Find or Create Product',
  description: 'Finds a product by SKU, then by exact name, or creates it',
  audience: 'both',
  aiMetadata: {
    description:
      'Looks up a catalog product by SKU (when given, variant SKUs included), then by exact name even if that product has another SKU, and returns the match if found, otherwise creates a new product from the supplied details (type, weight, and price required). Use instead of Create a Product when the item may already exist, to avoid duplicates. Idempotent: repeated calls match the same existing product by name rather than creating duplicates. When found, data is a list of matching products; when created, data is the new product object. partial_failure is set when BigCommerce saved the record without one of its values.',
    idempotent: true,
  },
  outputSchema: findOrCreateProductOutputSchema,
  props: {
    name: Property.ShortText({
      displayName: 'Product Name',
      description: 'Name of the product as shown in the store',
      placeholder: 'Blue T-Shirt',
      required: true,
    }),
    type: Property.StaticDropdown({
      displayName: 'Product Type',
      description: 'Physical or digital product',
      required: true,
      options: {
        options: [
          { label: 'Physical', value: 'physical' },
          { label: 'Digital', value: 'digital' },
        ],
      },
    }),
    weight: Property.Number({
      displayName: 'Weight',
      description: 'Product weight in the weight unit set in your store settings (for example lb or kg)',
      placeholder: '1.5',
      required: true,
    }),
    price: Property.Number({
      displayName: 'Price',
      description: 'Product price as a number, without a currency sign',
      placeholder: '19.99',
      required: true,
    }),
    sku: Property.ShortText({
      displayName: 'SKU',
      description: 'Matched first, variants included. Then the name is matched.',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    brand_id: Property.Number({
      displayName: 'Brand ID',
      description: 'Brand ID',
      required: false,
    }),
    category_ids: Property.ShortText({
      displayName: 'Category IDs',
      description: 'Comma-separated IDs from List Categories. Required on the V2 experience.',
      placeholder: '12, 15',
      required: false,
    }),
  },
  async run(context) {
    const auth = context.auth.props;
    const name = requiredText({ value: context.propsValue.name, field: 'Product Name' });
    const sku = context.propsValue.sku?.trim();
    const categories = parseOptionalIdList({ value: context.propsValue.category_ids, field: 'Category IDs' });
    const find = async () => {
      const bySku = sku ? await findProductsBySku({ auth, sku }) : [];
      if (bySku.length > 0) return bySku;
      const { data } = await bigCommerceApiService.fetchProducts({ auth, query: { name } });
      return data;
    };

    const existing = await find();
    if (existing.length > 0) {
      return { found: true, data: existing };
    }

    const create = async () => {
      const newProduct = await bigCommerceApiService.createProduct({
        auth,
        payload: {
          name,
          type: context.propsValue.type,
          sku: sku || undefined,
          description: context.propsValue.description,
          weight: context.propsValue.weight,
          price: context.propsValue.price,
          brand_id: context.propsValue.brand_id,
          categories,
        },
      });
      return {
        found: false as const,
        data: newProduct?.data,
        ...(newProduct?.partial_failure ? { partial_failure: newProduct.partial_failure } : {}),
      };
    };

    return await createOrFind({ create, find });
  },
});

async function findProductsBySku({ auth, sku }: { auth: bigCommerceAuth; sku: string }): Promise<BigCommerceRecord[]> {
  const products = await bigCommerceApiService.fetchProducts({ auth, query: { sku } });
  if (products.data.length > 0) return products.data;
  const variants = await bigCommerceApiService.fetchVariants({ auth, query: { sku } });
  const productIds = variants.data.map((variant) => variant['product_id']).filter((id) => typeof id === 'number');
  if (productIds.length === 0) return [];
  const owners = await bigCommerceApiService.fetchProducts({ auth, query: { 'id:in': productIds.join(',') } });
  return owners.data;
}
