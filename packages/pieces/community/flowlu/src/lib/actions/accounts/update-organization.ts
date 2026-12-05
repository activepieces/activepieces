import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { flowluAuth } from '../../auth';
import { flowluCommon, makeClient } from '../../common';
import { flowluProps, flowluWire } from '../../common/props';
import { flowluAccountGroups } from '../../common/account-groups';
import { flowluInput } from '../../common/utils';
import { accountOutputSchema } from '../../output-schemas';

export const updateOrganizationAction = createAction({
  auth: flowluAuth,
  name: 'flowlu_update_organization',
  classification: 'WRITE',
  displayName: 'Update CRM Organization',
  description: 'Updates an existing organization in CRM.',
  audience: 'human',
  aiMetadata: {
    description:
      'Updates fields on an existing CRM organization in Flowlu picked from a list. Only filled fields are sent; the account type is never changed. For agents use flowlu_account_update. Idempotent: repeating the same update leaves the organization unchanged.',
    idempotent: true,
  },
  props: {
    id: flowluCommon.organization_id(true, 'Organization'),
    update_note: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Organization Name',
      required: false,
    }),
    name_legal_full: Property.ShortText({
      displayName: 'Full Legal Name',
      required: false,
    }),
    ...flowluProps.account,
  },
  propertyGroups: [
    {
      key: 'organization',
      display: 'section',
      label: 'Organization to Update',
      icon: 'users',
      props: ['id', 'update_note', 'name', 'name_legal_full'],
    },
    ...flowluAccountGroups,
  ],
  outputSchema: accountOutputSchema,
  async run(context) {
    const id = flowluInput.requireId({
      value: context.propsValue.id,
      name: 'Organization',
    });
    return makeClient(context.auth).updateRecord(
      'crm',
      'account',
      id,
      flowluWire.account(context.propsValue)
    );
  },
});
