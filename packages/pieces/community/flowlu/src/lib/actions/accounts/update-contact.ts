import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { flowluAuth } from '../../auth';
import { flowluCommon, makeClient } from '../../common';
import { flowluInput } from '../../common/utils';
import { flowluProps, flowluWire } from '../../common/props';
import { flowluAccountGroups } from '../../common/account-groups';
import { accountEnvelopeOutputSchema } from '../../output-schemas';

export const updateContactAction = createAction({
  auth: flowluAuth,
  name: 'flowlu_update_contact',
  classification: 'WRITE',
  displayName: 'Update CRM Contact',
  description: 'Updates an existing contact in CRM.',
  audience: 'human',
  aiMetadata: {
    description:
      'Updates fields on an existing CRM account (contact) in Flowlu, identified by its account id. Use to change details such as name, contact info, or category on a known contact. Only the fields you fill are sent, so other fields keep their values; the account type is never changed. The id is required and must reference an existing contact. Idempotent: repeating the same update leaves the contact unchanged. For agents use flowlu_account_update.',
    idempotent: true,
  },
  props: {
    id: flowluCommon.contact_id(true),
    update_note: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    honorific_title_id: {
      ...flowluCommon.honorific_title_id(false),
      width: 'half',
    },
    first_name: Property.ShortText({
      displayName: 'First Name',
      required: false,
      width: 'half',
    }),
    middle_name: Property.ShortText({
      displayName: 'Middle Name',
      required: false,
      width: 'half',
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      required: false,
      width: 'half',
    }),
    ...flowluProps.account,
  },
  propertyGroups: [
    {
      key: 'contact',
      display: 'section',
      label: 'Contact to Update',
      icon: 'user',
      props: [
        'id',
        'update_note',
        'honorific_title_id',
        'first_name',
        'middle_name',
        'last_name',
      ],
    },
    ...flowluAccountGroups,
  ],
  outputSchema: accountEnvelopeOutputSchema,
  async run(context) {
    const id = flowluInput.requireId({
      value: context.propsValue.id,
      name: 'Contact ID',
    });
    const client = makeClient(context.auth);
    return await client.updateContact(
      id,
      flowluWire.account(context.propsValue)
    );
  },
});
