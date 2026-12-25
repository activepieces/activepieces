import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { deleteOutputSchema } from '../output-schemas';

export const deleteContact = createAction({
  auth: freshsalesAuth,
  name: 'delete_contact',
  displayName: 'Delete Contact',
  description: 'Delete a contact by its ID',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Deletes a Freshsales contact by numeric ID. Deleted contacts stay in the Freshsales recycle bin for 90 days. A second call for the same ID fails with a not-found error. Confirm the ID with Get Contact first.',
    idempotent: true,
  },
  outputSchema: deleteOutputSchema,
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Contact to Delete',
      icon: 'trash',
      props: ['contact_id', 'delete_info'],
    },
  ],
  props: {
    contact_id: Property.ShortText({
      displayName: 'Contact ID',
      description: 'Use the ID from a Find Contact by Email or trigger step',
      placeholder: '16000123456',
      required: true,
    }),
    delete_info: Property.MarkDown({
      value: 'Freshsales keeps deleted contacts in its recycle bin for 90 days.',
      variant: MarkdownVariant.INFO,
    }),
  },
  async run(context) {
    const id = freshsalesClient.requireId({ value: context.propsValue.contact_id, field: 'Contact ID' });
    await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.DELETE,
      path: `/api/contacts/${id}`,
    });
    return { id, deleted: true };
  },
});
