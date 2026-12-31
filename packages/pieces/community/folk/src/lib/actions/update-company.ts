import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { folkAuth } from '../common/auth';
import { folkOutputSchemas } from '../output-schemas';
import { HttpMethod } from '@activepieces/pieces-common';
import { folkClient } from '../common/client';
import { folkLegacy } from '../common/legacy';
import { folkProps } from '../common/props';

export const updateCompany = createAction({
  auth: folkAuth,
  name: 'updateCompany',
  classification: 'WRITE',
  displayName: 'Update Company',
  description: 'Update an existing company in your Folk workspace. Select the company from the dropdown to update its details.',
  audience: 'human',
  outputSchema: folkOutputSchemas.legacyCompanyWrite,
  aiMetadata: {
    description: 'Updates fields on an existing Folk company identified by its company ID; only the fields you supply are changed. Use when you already know the target company ID (look it up first with Find Company or Get Company). Not idempotent in general: re-running mutates the record on each call and supplied arrays such as emails or groups replace prior values, so resubmitting the same input is not guaranteed to be a no-op.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'record',
      label: 'Company to Update',
      icon: 'users',
      display: 'section',
      props: ['companyId'],
    },
    {
      key: 'changes',
      label: 'Changes',
      icon: 'text',
      display: 'section',
      props: ['changesInfo', 'name', 'industry', 'description', 'groupId'],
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
    companyId: folkProps.company_id(true),
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Company Name',
      required: false,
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
    groupId: folkProps.group_id({ description: 'Replaces every group the company is in now. Leaving a group also deletes the custom field values kept in it.' }),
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
    const { companyId, ...props } = context.propsValue;
    const body = folkLegacy.companyBody({ props });
    if (Object.keys(body).length === 0) {
      throw new Error('Nothing to update. Fill in at least one field to change.');
    }
    const company = await folkClient.sendData<Record<string, unknown>>({
      auth: context.auth,
      method: HttpMethod.PATCH,
      path: `/v1/companies/${folkClient.idSegment({ value: String(companyId ?? ''), label: 'Company' })}`,
      body,
    });
    return { company, success: true };
  },
});
