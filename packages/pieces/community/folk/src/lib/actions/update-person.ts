import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { folkAuth } from '../common/auth';
import { folkOutputSchemas } from '../output-schemas';
import { HttpMethod } from '@activepieces/pieces-common';
import { folkClient } from '../common/client';
import { folkLegacy } from '../common/legacy';
import { folkProps } from '../common/props';

export const updatePerson = createAction({
  auth: folkAuth,
  name: 'updatePerson',
  classification: 'WRITE',
  displayName: 'Update Person',
  description:
    'Update an existing person in your Folk workspace with new information.',
  audience: 'human',
  outputSchema: folkOutputSchemas.legacyPersonWrite,
  aiMetadata: {
    description: 'Updates fields on an existing Folk person identified by their person ID; only the fields you supply are changed, and supplied company names that do not yet exist are created. Use when you already know the target person ID (look it up first with List People or Get Person). Not idempotent in general: re-running mutates the record each call and supplied arrays replace prior values, so resubmitting the same input is not guaranteed to be a no-op.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'record',
      label: 'Person to Update',
      icon: 'user',
      display: 'section',
      props: ['personId'],
    },
    {
      key: 'changes',
      label: 'Changes',
      icon: 'text',
      display: 'section',
      props: ['changesInfo', 'firstName', 'lastName', 'fullName', 'birthday', 'description', 'groupId'],
    },
    {
      key: 'work',
      label: 'Work',
      icon: 'users',
      display: 'section',
      props: ['jobTitle', 'companyIds', 'companyNames'],
    },
    {
      key: 'contact',
      label: 'Contact Details',
      icon: 'inbox',
      display: 'section',
      props: ['listsWarning', 'emails', 'phones', 'urls', 'addresses'],
    },
  ],
  props: {
    personId: folkProps.person_id(true),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    firstName: Property.ShortText({
      displayName: 'First Name',
      required: false,
      placeholder: 'e.g. Ada',
      width: 'half',
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      required: false,
      placeholder: 'e.g. Lovelace',
      width: 'half',
    }),
    fullName: Property.ShortText({
      displayName: 'Full Name',
      description: 'Use this instead when you only have the whole name.',
      required: false,
      placeholder: 'e.g. Ada Lovelace',
    }),
    birthday: Property.ShortText({
      displayName: 'Birthday',
      description: 'Year, month and day, as YYYY-MM-DD.',
      required: false,
      placeholder: '1990-01-31',
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
      placeholder: 'A short note about this person',
    }),
    groupId: folkProps.group_id({ description: 'Replaces every group the person is in now. Leaving a group also deletes the custom field values kept in it.' }),
    jobTitle: Property.ShortText({
      displayName: 'Job Title',
      required: false,
      placeholder: 'e.g. Sales Manager',
    }),
    companyIds: folkProps.companyIds({
      description: 'Replaces the current companies. The first one is the primary one.',
    }),
    companyNames: Property.Array({
      displayName: 'Company Names',
      description: 'Added after the picked companies. Together they replace the current ones. Folk creates any that are missing.',
      required: false,
      properties: {
        value: Property.ShortText({
          displayName: 'Company Name',
          required: true,
          placeholder: 'e.g. Acme Inc.',
        }),
      },
    }),
    listsWarning: Property.MarkDown({
      value: 'A list you fill in replaces the whole list in Folk. Include every value you want to keep.',
      variant: MarkdownVariant.WARNING,
    }),
    emails: folkProps.emails(),
    phones: folkProps.phones(),
    urls: folkProps.urls(),
    addresses: folkProps.addresses(),
  },
  async run(context) {
    const { personId, ...props } = context.propsValue;
    const body = folkLegacy.personBody({ props });
    if (Object.keys(body).length === 0) {
      throw new Error('Nothing to update. Fill in at least one field to change.');
    }
    const data = await folkClient.sendData<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.PATCH,
      path: `/v1/people/${folkClient.idSegment({ value: String(personId ?? ''), label: 'Person' })}`,
      body,
    });
    return { data, success: true };
  },
});
