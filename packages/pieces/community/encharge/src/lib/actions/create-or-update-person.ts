import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from '../common/client';
import { enchargeProps } from '../common/props';

export const createOrUpdatePersonAction = createAction({
  auth: enchargeAuth,
  name: 'create_or_update_person',
  displayName: 'Create or Update Person',
  description: 'Add a person to Encharge, or update the person with the same email or user ID',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a person in Encharge, or updates the existing person matched by email or user ID, and can add tags. Only the fields given are changed, and an archived person that matches is restored. To record something the person did, use Record Event instead. Safe to retry.',
    idempotent: true,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The email address of the person. Fill in Email, User ID, or both.',
      required: false,
    }),
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Your own ID for the person, for example their ID in your app or shop.',
      required: false,
    }),
    firstName: Property.ShortText({ displayName: 'First Name', required: false }),
    lastName: Property.ShortText({ displayName: 'Last Name', required: false }),
    tags: enchargeProps.tags({ description: 'Tags to add to the person. Tags the person already has stay.' }),
    newTags: enchargeProps.newTags(),
    fields: enchargeProps.personFields(),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.props.apiKey;
    const email = enchargeApi.text(propsValue.email);
    const userId = enchargeApi.text(propsValue.userId);
    if (email === undefined && userId === undefined) {
      throw new Error('Fill in an Email or a User ID, so Encharge knows which person to create or update.');
    }
    const identity = { ...(email === undefined ? {} : { email }), ...(userId === undefined ? {} : { userId }) };
    const body = await enchargeApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/people',
      body: [
        {
          ...enchargeApi.filled(propsValue.fields),
          ...enchargeApi.filled({ firstName: propsValue.firstName, lastName: propsValue.lastName }),
          ...identity,
        },
      ],
    });
    const saved = enchargeApi.records(enchargeApi.isRecord(body) ? body['users'] : undefined)[0];
    if (saved === undefined) {
      throw new Error('Encharge did not save the person. The account may have reached its people limit.');
    }
    const tags = enchargeApi.texts([...enchargeApi.texts(propsValue.tags), ...enchargeApi.texts(propsValue.newTags)]);
    if (tags.length > 0) {
      const id = enchargeApi.text(saved['id']);
      await enchargeApi
        .call({
          apiKey,
          method: HttpMethod.POST,
          path: '/tags',
          body: { tag: tags.join(','), ...(id === undefined ? identity : { id }) },
        })
        .catch((error: unknown) => {
          throw new Error(
            `The person was saved, but the tags were not added. ${error instanceof Error ? error.message : 'Encharge could not be reached.'}`
          );
        });
    }
    return { ...enchargeApi.flat({ value: saved }), tags_added: tags.join(', ') };
  },
});
