import { createAction, Property } from '@activepieces/pieces-framework';
import { cmsAuth } from '../../auth';
import { totalcmsOperations } from '../../common/operations';
import { totalcmsProps } from '../../common/props';
import { totalcmsOutputSchemas } from '../../output-schemas';

export const createDeckItemByIdAction = createAction({
  name: 'create_deck_item_by_id',
  classification: 'WRITE',
  auth: cmsAuth,
  displayName: 'Add Item to Deck (by ID)',
  description: 'Adds a new item to a deck (repeatable group of fields) of an object.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Adds one item to a deck field (a repeatable group of fields, such as slides or FAQ entries) of a Total CMS object, given the collection ID, object ID, deck field name and a JSON object of the item field values. Find deck fields with Get Collection Fields (by ID), where their field type is deck. Leave Item ID empty to let Total CMS generate it; an existing Item ID fails. Each call adds another item.',
    idempotent: false,
  },
  props: {
    collection: totalcmsProps.collectionIdText(),
    object_id: totalcmsProps.objectIdText(),
    field: Property.ShortText({
      displayName: 'Deck Field Name',
      description: 'The name of the deck field, for example slides.',
      required: true,
    }),
    ...totalcmsOperations.deckItemProps(),
  },
  outputSchema: totalcmsOutputSchemas.deckItem,
  async run(context) {
    return totalcmsOperations.createDeckItem({ auth: context.auth, input: context.propsValue });
  },
});
