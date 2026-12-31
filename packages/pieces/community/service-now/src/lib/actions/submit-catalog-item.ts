import { createAction, Property } from '@activepieces/pieces-framework';
import { z } from 'zod';
import { CatalogOrderResultSchema } from '../common/types';
import {
  catalogItemDropdown,
  catalogItemSysIdProp,
  createServiceNowClient,
  servicenowAuth,
  resolveSysId,
} from '../common/props';

const VariablesSchema = z.record(z.string(), z.unknown()).optional();
const QuantitySchema = z.number().int().min(1).max(100).default(1);

export const submitCatalogItemAction = createAction({
  auth: servicenowAuth,
  name: 'submit_catalog_item',
  classification: 'WRITE',
  displayName: 'Submit Catalog Request',
  description:
    'Order a catalog item. Submits a service catalog request and returns the resulting request number.',
  audience: 'both',
  aiMetadata: {
    description:
      'Places an order for a service catalog item, creating a new catalog request with the given quantity, requested-for user, and item variables. Use to provision or request something from the catalog; call Get Catalog Item first to learn the expected variables. Not idempotent — each call submits another request. Requires the catalog item sys_id (from the dropdown or a raw sys_id).',
    idempotent: false,
  },
  props: {
    item_sys_id: catalogItemDropdown,
    manual_item_sys_id: catalogItemSysIdProp,
    quantity: Property.Number({
      displayName: 'Quantity',
      description: 'From 1 to 100.',
      required: false,
      defaultValue: 1,
    }),
    requested_for: Property.ShortText({
      displayName: 'Requested For',
      description: 'Sys ID of the user. Empty means the connected user.',
      required: false,
    }),
    variables: Property.Object({
      displayName: 'Variables',
      description:
        'Variable names and values. Get Catalog Item lists the names.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Catalog Item',
      icon: 'tag',
      props: ['item_sys_id', 'manual_item_sys_id'],
    },
    {
      key: 'order',
      display: 'section',
      label: 'Order',
      icon: 'inbox',
      props: ['quantity', 'requested_for', 'variables'],
    },
  ],
  async run(context) {
    const { item_sys_id, manual_item_sys_id, quantity, requested_for, variables } =
      context.propsValue;

    const sysId = resolveSysId({
      selected: item_sys_id,
      manual: manual_item_sys_id,
      label: 'catalog item',
    });
    const parsedQuantity = QuantitySchema.parse(quantity ?? 1);
    const parsedVariables = VariablesSchema.parse(variables);

    const client = createServiceNowClient(context.auth);
    const result = await client.orderCatalogItem({
      item_sys_id: sysId,
      quantity: parsedQuantity,
      variables: parsedVariables,
      requested_for,
    });

    return CatalogOrderResultSchema.parse(result);
  },
});
