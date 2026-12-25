import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { deleteOutputSchema } from '../output-schemas';

export const forgetContact = createAction({
  auth: freshsalesAuth,
  name: 'forget_contact',
  displayName: 'Forget Contact (GDPR)',
  description: 'Permanently erase a contact and all its data',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'IRREVERSIBLE GDPR erase: hard-deletes a Freshsales contact by numeric ID together with all its associated data (notes, activities, emails); it cannot be restored. Use only when the person asked to be forgotten; for a normal removal use Delete Contact instead. A second call for the same ID fails with a not-found error.',
    idempotent: true,
  },
  outputSchema: deleteOutputSchema,
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Contact to Erase',
      icon: 'trash',
      props: ['contact_id', 'forget_warning'],
    },
  ],
  props: {
    contact_id: Property.ShortText({
      displayName: 'Contact ID',
      description: 'Use the ID from a Find Contact by Email or trigger step',
      placeholder: '16000123456',
      required: true,
    }),
    forget_warning: Property.MarkDown({
      value: 'This erases the contact and all its data for good. It cannot be restored.',
      variant: MarkdownVariant.WARNING,
    }),
  },
  async run(context) {
    const id = freshsalesClient.requireId({
      value: context.propsValue.contact_id,
      field: 'Contact ID',
    });
    await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.DELETE,
      path: `/api/contacts/${id}/forget`,
    });
    return { id, deleted: true };
  },
});
