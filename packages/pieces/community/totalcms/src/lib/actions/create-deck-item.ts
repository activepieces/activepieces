import { createAction } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsOperations } from '../common/operations';
import { totalcmsProps } from '../common/props';
import { totalcmsOutputSchemas } from '../output-schemas';

export const createDeckItemAction = createAction({
  name: 'create_deck_item',
  classification: 'WRITE',
  auth: cmsAuth,
  displayName: 'Add Item to Deck',
  description: 'Adds a new item to a deck (repeatable group of fields) of an object.',
  audience: 'human',
  aiMetadata: {
    description:
      'Adds one item to a deck field (a repeatable group of fields, such as slides or FAQ entries) of a Total CMS object, from a JSON object of the item field values. Leave Item ID empty to let Total CMS generate it; an Item ID that already exists in the deck fails. Each call adds another item.',
    idempotent: false,
  },
  props: {
    collection: totalcmsProps.collection(),
    object_id: totalcmsProps.object(),
    field: totalcmsProps.schemaField({
      displayName: 'Deck Field',
      description: 'The deck field to add the item to.',
      fieldTypes: ['deck'],
      emptyPlaceholder: 'This collection has no deck fields.',
    }),
    ...totalcmsOperations.deckItemProps(),
  },
  outputSchema: totalcmsOutputSchemas.deckItem,
  async run(context) {
    return totalcmsOperations.createDeckItem({ auth: context.auth, input: context.propsValue });
  },
});
