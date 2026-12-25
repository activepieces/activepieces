import { createAction, Property } from '@activepieces/pieces-framework';
import { folkAuth } from '../common/auth';
import { folkOutputSchemas } from '../output-schemas';
import { HttpMethod } from '@activepieces/pieces-common';
import { folkClient } from '../common/client';
import { folkLegacy } from '../common/legacy';
import { folkProps } from '../common/props';

export const createPerson = createAction({
  auth: folkAuth,
  name: 'createPerson',
  classification: 'WRITE',
  displayName: 'Create Person',
  description:
    'Create a new person in your Folk workspace. You can link them to a company, add contact details, and assign to a group.',
  audience: 'human',
  outputSchema: folkOutputSchemas.legacyPersonCreate,
  aiMetadata: {
    description: 'Creates a new person (contact) record in the Folk CRM, optionally linking them to companies by ID or name, setting a job title and birthday, and adding emails, phones, addresses, URLs, and a group. Use to add a new contact when none exists; provide a name via first/last or full name. Not idempotent: each call creates a separate person, so check for existing contacts first to avoid duplicates.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'person',
      label: 'Person',
      icon: 'user',
      display: 'section',
      props: ['firstName', 'lastName', 'fullName', 'birthday', 'description', 'groupId'],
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
      props: ['emails', 'phones', 'urls', 'addresses'],
    },
  ],
  props: {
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
    groupId: folkProps.group_id({ description: 'The new person is added to this group.' }),
    jobTitle: Property.ShortText({
      displayName: 'Job Title',
      required: false,
      placeholder: 'e.g. Sales Manager',
    }),
    companyIds: folkProps.companyIds({
      description: 'Type to search by name. The first one is the primary company.',
    }),
    companyNames: Property.Array({
      displayName: 'Company Names',
      description: 'Added after the picked companies. Folk creates any that are missing.',
      required: false,
      properties: {
        value: Property.ShortText({
          displayName: 'Company Name',
          required: true,
          placeholder: 'e.g. Acme Inc.',
        }),
      },
    }),
    emails: folkProps.emails(),
    phones: folkProps.phones(),
    urls: folkProps.urls(),
    addresses: folkProps.addresses(),
  },
  async run(context) {
    const body = folkLegacy.personBody({ props: context.propsValue });
    return folkClient.sendData<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/v1/people',
      body,
    });
  },
});
