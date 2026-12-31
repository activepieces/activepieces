import { createAction } from '@activepieces/pieces-framework';
import { CatalogItemSchema } from '../common/types';
import {
  catalogItemDropdown,
  catalogItemSysIdProp,
  createServiceNowClient,
  servicenowAuth,
  resolveSysId,
} from '../common/props';

export const getCatalogItemAction = createAction({
  auth: servicenowAuth,
  name: 'get_catalog_item',
  classification: 'READ',
  displayName: 'Get Catalog Item',
  description:
    'Retrieve full details of a catalog item including its variable definitions. Use this before "Submit Catalog Request" to discover the variables expected by the item.',
  audience: 'both',
  aiMetadata: {
    description:
      'Fetches the full definition of a service catalog item, including its variable schema, identified by its sys_id (select from the catalog dropdown or pass a raw sys_id). Use this before Submit Catalog Request to discover which variables that item expects. Read-only and idempotent. Requires the catalog item sys_id.',
    idempotent: true,
  },
  props: {
    item_sys_id: catalogItemDropdown,
    manual_item_sys_id: catalogItemSysIdProp,
  },
  propertyGroups: [
    {
      key: 'item',
      display: 'section',
      label: 'Catalog Item',
      icon: 'tag',
      props: ['item_sys_id', 'manual_item_sys_id'],
    },
  ],
  async run(context) {
    const { item_sys_id, manual_item_sys_id } = context.propsValue;
    const sysId = resolveSysId({
      selected: item_sys_id,
      manual: manual_item_sys_id,
      label: 'catalog item',
    });

    const client = createServiceNowClient(context.auth);
    const result = await client.getCatalogItem({ item_sys_id: sysId });

    return CatalogItemSchema.parse(result);
  },
});
