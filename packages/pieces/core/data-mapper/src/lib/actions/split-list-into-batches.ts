import { chunk, createAction, Property } from '@activepieces/pieces-framework';

export const splitListIntoBatches = createAction({
  audience: 'both',
  name: 'split_list_into_batches',
  classification: 'READ',
  displayName: 'Split List into Batches',
  description: 'Split a list into smaller lists of a set size.',
  aiMetadata: {
    description:
      'Splits a list from an earlier step into consecutive batches of at most Batch Size items, keeping the order. Use it before a Loop on Items when a later step takes a limited number of items per call, for example 200 records for Tables. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    items: Property.Array({
      displayName: 'List',
      description: 'The list to split. Insert a list from an earlier step.',
      required: true,
    }),
    batchSize: Property.Number({
      displayName: 'Batch Size',
      description: 'How many items go in each batch. The last batch can be smaller.',
      required: true,
      defaultValue: 200,
    }),
  },
  async run({ propsValue }) {
    const { items, batchSize } = propsValue;
    if (!Number.isInteger(batchSize) || batchSize < 1) {
      throw new Error(`Batch Size must be a whole number of 1 or more. It is ${batchSize}.`);
    }
    return chunk(items, batchSize);
  },
});
