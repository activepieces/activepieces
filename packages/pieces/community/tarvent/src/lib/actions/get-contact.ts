import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventOperations } from '../common/operations';
import { tarventOutputSchemas } from '../output-schemas';

export const getContact = createAction({
  auth: tarventAuth,
  name: 'tarvent_get_contact',
  classification: 'READ',
  displayName: 'Find Contact',
  description: 'Finds one contact in an audience by email or by contact ID.',
  audience: 'human',
  aiMetadata: {
    description:
      'Looks up a single Tarvent contact in an audience by email address or by contact ID (give exactly one). Returns found=false with contact=null when there is no match, instead of failing. If the audience uses a custom identifier, an email lookup returns the first contact with that email, so use the ID when precision matters. To list many contacts use List Contacts. Read-only.',
    idempotent: true,
  },
  outputSchema: tarventOutputSchemas.findContact,
  props: {
    audienceId: tarventCommon.audienceId(true, 'Audience to search.'),
    find_note: Property.MarkDown({
      value: 'Fill in the email or the contact ID, not both.',
      variant: MarkdownVariant.INFO,
    }),
    email: Property.ShortText({ displayName: 'Email', required: false }),
    contactId: Property.ShortText({ displayName: 'Contact ID', description: 'Find it on the contact\'s details page in Tarvent.', required: false }),
  },
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['audienceId', 'find_note', 'email', 'contactId'],
    },
  ],
  async run(context) {
    return tarventOperations.findContact({ auth: context.auth.props, audienceId: context.propsValue.audienceId, email: context.propsValue.email, contactId: context.propsValue.contactId, legacyIdInEmail: true });
  },
});
