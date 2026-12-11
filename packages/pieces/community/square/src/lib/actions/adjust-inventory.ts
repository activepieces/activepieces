import { createAction, Property } from '@activepieces/pieces-framework';
import { squareAuth } from '../auth';
import { squareIdempotency } from '../common/idempotency';
import { squareInputs } from '../common/inputs';
import { squareMoney } from '../common/money';
import { squareOps } from '../common/operations';
import { squareProps } from '../common/props';
import { squareOutputSchemas } from '../output-schemas';

export const adjustInventoryAction = createAction({
  name: 'adjust_inventory',
  classification: 'WRITE',
  auth: squareAuth,
  displayName: 'Adjust Inventory',
  description: 'Adds or removes stock for an item variation. Needs a connection created or reconnected with piece version 1.0.0 or later.',
  audience: 'human',
  aiMetadata: {
    description: 'Adds or removes stock for a variation picked from lists; agents use Adjust Inventory (by ID). A retried step returns the same change instead of repeating the write, and identical calls within one run (for example a loop with the same input) count as one; set Idempotency Key (for example to the loop item) to keep them separate. A new run writes again.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'item', display: 'section', label: 'Item', icon: 'tag', props: ['item', 'variation_id', 'location_id'] },
    { key: 'change', display: 'section', label: 'Change', icon: 'sliders', props: ['reason', 'quantity'] },
  ],
  props: {
    item: squareProps.catalogItem({ required: true }),
    variation_id: squareProps.variation({ required: true }),
    location_id: squareProps.location({ required: true }),
    reason: reasonProp(),
    quantity: Property.ShortText({ displayName: 'Quantity', description: 'Units to add or remove; decimals allowed.', placeholder: '5', required: true }),
    idempotency_key: squareProps.idempotencyKey(),
  },
  outputSchema: squareOutputSchemas.inventoryCounts,
  async run(context) {
    const p = context.propsValue;
    const change = squareOps.adjustmentChange({
      variationId: squareInputs.requireId({ value: p.variation_id, label: 'Variation' }),
      locationId: squareInputs.requireId({ value: p.location_id, label: 'Location' }),
      quantity: squareMoney.quantity({ value: p.quantity, label: 'Quantity' }),
      reason: squareInputs.requireText({ value: p.reason, label: 'Reason' }),
    });
    return squareIdempotency.execute({ context, action: 'adjust_inventory', input: change, send: ({ idempotencyKey }) => squareOps.changeInventory({ auth: context.auth, change: { ...change, adjustment: { ...change.adjustment, occurred_at: new Date().toISOString() } }, idempotencyKey }) });
  },
});

function reasonProp() {
  return Property.StaticDropdown({
    displayName: 'Reason',
    required: true,
    display: 'cards',
    defaultValue: 'RECEIVED',
    options: {
      options: [
        { label: 'Received', value: 'RECEIVED', description: 'Adds stock', icon: 'inbox' },
        { label: 'Sold', value: 'SOLD', description: 'Removes stock', icon: 'tag' },
        { label: 'Waste', value: 'WASTE', description: 'Thrown away', icon: 'trash' },
      ],
    },
  });
}

export const inventoryReasonProp = reasonProp;
