import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { twentyAuth } from '../auth';
import { twentyApi } from '../common/api';
import { updatePersonOutputSchema } from '../output-schemas';

export const updatePersonAction = createAction({
  auth: twentyAuth,
  name: 'update_person',
  outputSchema: updatePersonOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Person',
  description: 'Updates an existing person record in Twenty CRM.',
  audience: 'human',
  aiMetadata: { description: 'Updates an existing person in Twenty CRM, identified by the required person ID (resolve it first with Find Person). Patches only the supplied first name, last name, and/or email, merging name changes with the current record; if no fields are given it simply returns the current record. Idempotent: targets a fixed ID and re-applying the same field values leaves the record unchanged.', idempotent: true },
  props: {
    personId: Property.ShortText({
      displayName: 'Person ID',
      description: 'From Find Person or the New Person trigger.',
      placeholder: '3f0c2a9e-5b1d-4c7a-9e21-8d4f6b2c1a70',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    firstName: Property.ShortText({
      displayName: 'First Name',
      placeholder: 'Jane',
      width: 'half',
      required: false,
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      placeholder: 'Doe',
      width: 'half',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Saved as the primary email. Must be unique in Twenty.',
      placeholder: 'jane@example.com',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Person to update',
      icon: 'user',
      props: ['personId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'text',
      props: ['changesInfo', 'firstName', 'lastName', 'email'],
    },
  ],
  async run(context) {
    const { personId, firstName, lastName, email } = context.propsValue;

    return await twentyApi.updatePerson({
      auth: context.auth,
      personId,
      firstName,
      lastName,
      email,
    });
  },
});
