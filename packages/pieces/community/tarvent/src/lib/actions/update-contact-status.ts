import { createAction, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventClient } from '../common/client';
import { tarventOutputSchemas } from '../output-schemas';

export const updateContactStatus = createAction({
  auth: tarventAuth,
  name: 'tarvent_update_contact_status',
  classification: 'WRITE',
  displayName: 'Subscribe or Unsubscribe Contact',
  description: 'Subscribes or unsubscribes a contact in an audience.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sets one Tarvent contact\'s subscription status to subscribed (ACTIVE) or unsubscribed (OPT_OUT) by contact ID. Unsubscribing stops campaign email to the contact but keeps the record and can be reversed. Use for consent changes; to block an address account-wide use Add Contact To Suppression List. Idempotent: it sets an absolute status.',
    idempotent: true,
  },
  outputSchema: tarventOutputSchemas.contactStatus,
  propertyGroups: [
    { key: 'subscription', display: 'section', label: 'Subscription', icon: 'user', props: ['contactId', 'action'] },
  ],
  props: {
    contactId: tarventCommon.contactId,
    action: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Subscribe or unsubscribe the contact.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Subscribe', value: 'ACTIVE', description: 'Gets email', icon: 'inbox' },
          { label: 'Unsubscribe', value: 'OPT_OUT', description: 'No email', icon: 'user' },
        ],
      },
    }),
  },
  async run(context) {
    const id = tarventCommon.requireText({ value: context.propsValue.contactId, label: 'Contact ID' });
    const status = context.propsValue.action;
    if (status !== 'ACTIVE' && status !== 'OPT_OUT') {
      throw new Error('Status must be ACTIVE (subscribe) or OPT_OUT (unsubscribe).');
    }
    await tarventClient.booleanMutation({
      auth: context.auth.props,
      operation: 'UpdateContactStatus',
      field: 'updateContactStatus',
      argDefs: '$input: UpdateContactStatusInput!',
      args: 'input: $input',
      variables: { input: { id, status } },
    });
    return { success: true, contactId: id, status };
  },
});
