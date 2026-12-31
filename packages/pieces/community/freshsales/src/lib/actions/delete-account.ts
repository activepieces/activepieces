import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { deleteOutputSchema } from '../output-schemas';

export const deleteAccount = createAction({
  auth: freshsalesAuth,
  name: 'delete_account',
  displayName: 'Delete Account',
  description: 'Delete an account by its ID',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Deletes a Freshsales account (sales account) by numeric ID. Deleted accounts go to the Freshsales recycle bin, where they can be restored for a limited time. With Delete Linked Contacts and Deals on, its contacts and open deals are deleted too. A second call for the same ID fails with a not-found error. Confirm the ID with Get Account first.',
    idempotent: true,
  },
  outputSchema: deleteOutputSchema,
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Account to Delete',
      icon: 'trash',
      props: ['account_id', 'delete_associated', 'delete_info'],
    },
  ],
  props: {
    account_id: Property.ShortText({
      displayName: 'Account ID',
      description: 'Use the ID from a Find Account by Name or trigger step',
      placeholder: '16000123456',
      required: true,
    }),
    delete_info: Property.MarkDown({
      value: 'Deleted accounts go to the Freshsales recycle bin, where you can restore them for a limited time.',
      variant: MarkdownVariant.INFO,
    }),
    delete_associated: Property.Checkbox({
      displayName: 'Delete Linked Contacts and Deals',
      description: 'Also deletes the contacts and open deals of this account',
      required: false,
      defaultValue: false,
    }),
  },
  async run(context) {
    const id = freshsalesClient.requireId({
      value: context.propsValue.account_id,
      field: 'Account ID',
    });
    await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.DELETE,
      path: `/api/sales_accounts/${id}`,
      query: context.propsValue.delete_associated
        ? { delete_associated_contacts_deals: 'true' }
        : undefined,
    });
    return { id, deleted: true };
  },
});
