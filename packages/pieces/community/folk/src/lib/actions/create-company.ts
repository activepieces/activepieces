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
  description: 'Create a company in your Folk workspace, or update the one that already has the same name.',
  audience: 'human',
  outputSchema: folkOutputSchemas.legacyCompanyWrite,
  aiMetadata: {
    description: 'Creates a company record in the Folk CRM, optionally attaching addresses, emails, phone numbers, URLs, an industry, and a group assignment. Only the company name is required. Company names are unique in Folk: if the name already exists, that company is updated and returned instead, with the given text fields replaced and the given lists and group added. Search with Find Company first to avoid changing an existing company.',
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
      description: 'If Folk already has a company with this name, that company is updated instead.',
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
    groupId: folkProps.group_id({ description: 'The company is added to this group.' }),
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
