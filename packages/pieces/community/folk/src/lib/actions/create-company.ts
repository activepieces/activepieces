import { createAction, Property } from '@activepieces/pieces-framework';
import { folkAuth } from '../common/auth';
import { folkOutputSchemas } from '../output-schemas';
import { HttpMethod } from '@activepieces/pieces-common';
import { folkClient } from '../common/client';
import { folkLegacy } from '../common/legacy';
import { folkProps } from '../common/props';

export const createCompany = createAction({
  auth: folkAuth,
  name: 'createCompany',
  classification: 'WRITE',
  displayName: 'Create Company',
  description: 'Create a new company in your Folk workspace. You can add emails, links, phone numbers, and assign it to a group.',
  audience: 'human',
  outputSchema: folkOutputSchemas.legacyCompanyWrite,
  aiMetadata: {
    description: 'Creates a new company record in the Folk CRM, optionally attaching addresses, emails, phone numbers, URLs, an industry, and a group assignment. Use when a company does not yet exist in Folk; only the company name is required. Not idempotent: each call creates a separate company even with identical input, so guard against duplicates (e.g. search with Find Company first).',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'company',
      label: 'Company',
      icon: 'users',
      display: 'section',
      props: ['name', 'industry', 'description', 'groupId'],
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
    name: Property.ShortText({
      displayName: 'Company Name',
      required: true,
      placeholder: 'e.g. Acme Inc.',
    }),
    industry: Property.ShortText({
      displayName: 'Industry',
      required: false,
      placeholder: 'e.g. Software',
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
      placeholder: 'What the company does',
    }),
    groupId: folkProps.group_id({ description: 'The new company is added to this group.' }),
    emails: folkProps.emails(),
    phones: folkProps.phones(),
    urls: folkProps.urls(),
    addresses: folkProps.addresses(),
  },
  async run(context) {
    const body = folkLegacy.companyBody({ props: context.propsValue });
    const company = await folkClient.sendData<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/v1/companies',
      body,
    });
    return { company, success: true };
  },
});
